"""Sensors.

Most only show a value of the cloud: one entry in a table below, no class.
The classes further down calculate or remember something.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from typing import Any

from homeassistant.components.sensor import (
    SensorDeviceClass,
    SensorEntity,
    SensorEntityDescription,
    SensorStateClass,
)
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import (
    PERCENTAGE,
    EntityCategory,
    UnitOfElectricCurrent,
    UnitOfMass,
    UnitOfTime,
    UnitOfVolume,
    UnitOfVolumeFlowRate,
)
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.helpers.restore_state import RestoreEntity
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from .const import DOMAIN, REGENERATION_STEPS
from .coordinator import GruenbeckDataUpdateCoordinator
from .entity import GruenbeckEntity

HARDNESS = "°dH"


def _first(data: dict[str, Any] | None, *keys: str) -> Any:
    """Return the first non-empty value of the given keys."""
    if not isinstance(data, dict):
        return None
    for key in keys:
        value = data.get(key)
        if value not in (None, "", "--:--"):
            return value
    return None


def _parse_date(value: Any) -> date | None:
    """Parse a cloud date (yyyy.mm.dd or yyyy-mm-dd)."""
    if not isinstance(value, str):
        return None
    for fmt in ("%Y.%m.%d", "%Y-%m-%d"):
        try:
            return datetime.strptime(value[:10], fmt).date()
        except ValueError:
            continue
    return None


def _latest_error(info: dict[str, Any] | None) -> str | None:
    """Return the message of the newest unresolved error."""
    errors = (info or {}).get("errors")
    if not isinstance(errors, list):
        return None
    open_errors = [e for e in errors if isinstance(e, dict) and not e.get("isResolved")]
    if not open_errors:
        return "OK"
    newest = max(open_errors, key=lambda e: e.get("date") or "")
    return newest.get("message") or newest.get("description") or str(newest.get("errorCode"))


def _yesterday_value(entries: Any, field: str = "value") -> float | None:
    """Return the measurement of yesterday.

    The cloud only provides completed days, so there is no value for today.
    """
    if not isinstance(entries, list):
        return None
    wanted = (dt_util.now().date() - timedelta(days=1)).isoformat()
    for entry in entries:
        if isinstance(entry, dict) and str(entry.get("date", ""))[:10] == wanted:
            return entry.get(field)
    return None


def _recent_entries(entries: Any, field: str = "value") -> dict[str, Any]:
    """Return the last 14 daily values as attributes."""
    if not isinstance(entries, list):
        return {}
    valid = [e for e in entries if isinstance(e, dict) and "date" in e]
    valid.sort(key=lambda e: str(e["date"]))
    return {str(e["date"])[:10]: e.get(field) for e in valid[-14:]}


def _regeneration_phase(value: Any) -> str | None:
    """Return the regeneration phase as translatable state."""
    if value is None:
        return None
    try:
        return REGENERATION_STEPS.get(int(value), "other")
    except (TypeError, ValueError):
        return "other"


def _regeneration_times(params: dict[str, Any] | None) -> str | None:
    """Return the configured regeneration times (Monday slots)."""
    times = [
        value
        for key in ("pregmo1", "pregmo2", "pregmo3")
        if (value := _first(params, key)) is not None
    ]
    return ", ".join(times) if times else None


def _next_regeneration_window(params: dict[str, Any] | None) -> datetime | None:
    """Return the next configured regeneration time after now.

    In IQ mode the device decides itself whether it regenerates at such a
    time, so this is the next possible slot, not a fixed appointment.
    """
    slots = []
    for key in ("pregmo1", "pregmo2", "pregmo3"):
        value = _first(params, key)
        try:
            hour, minute = (int(part) for part in str(value).split(":"))
        except (TypeError, ValueError):
            continue
        slots.append((hour, minute))
    if not slots:
        return None
    now = dt_util.now()
    candidates = [
        (now + timedelta(days=day)).replace(
            hour=hour, minute=minute, second=0, microsecond=0
        )
        for day in (0, 1)
        for hour, minute in slots
    ]
    return min(c for c in candidates if c > now)


type Coordinator = GruenbeckDataUpdateCoordinator


@dataclass(frozen=True, kw_only=True)
class GruenbeckSensorDescription(SensorEntityDescription):
    """A sensor that shows one value."""

    # Without it the live value named like the key is shown
    value: Callable[[Coordinator], Any] | None = None
    attributes: Callable[[dict[str, Any]], dict[str, Any]] | None = None
    # Key in the data of the coordinator the sensor needs
    source: str | None = None


def _live(key: str, **more: Any) -> GruenbeckSensorDescription:
    """Return the sensor of a live value."""
    return GruenbeckSensorDescription(key=key, **more)


def _capacity(key: str) -> GruenbeckSensorDescription:
    """Return a sensor for the litres left, not for statistics."""
    return _live(
        key,
        device_class=SensorDeviceClass.VOLUME,
        native_unit_of_measurement=UnitOfVolume.LITERS,
    )


def _percent(key: str, **more: Any) -> GruenbeckSensorDescription:
    """Return a sensor in percent."""
    return _live(
        key,
        native_unit_of_measurement=PERCENTAGE,
        state_class=SensorStateClass.MEASUREMENT,
        **more,
    )


def _flow(key: str, **more: Any) -> GruenbeckSensorDescription:
    """Return a sensor for a flow."""
    return _live(
        key,
        device_class=SensorDeviceClass.VOLUME_FLOW_RATE,
        native_unit_of_measurement=UnitOfVolumeFlowRate.LITERS_PER_MINUTE,
        state_class=SensorStateClass.MEASUREMENT,
        **more,
    )


def _water_counter(key: str, unit: UnitOfVolume) -> GruenbeckSensorDescription:
    """Return a sensor for a water counter of the softener."""
    return _live(
        key,
        device_class=SensorDeviceClass.WATER,
        native_unit_of_measurement=unit,
        state_class=SensorStateClass.TOTAL_INCREASING,
    )


# Live values every softener has
LIVE_SENSORS = (
    _capacity("mrescapa1"),
    _percent("mresidcap1"),
    _live(
        "mcapacity",
        device_class=SensorDeviceClass.VOLUME,
        native_unit_of_measurement=UnitOfVolume.CUBIC_METERS,
    ),
    _live("mcountreg", state_class=SensorStateClass.TOTAL_INCREASING),
    _live(
        "msaltusage",
        device_class=SensorDeviceClass.WEIGHT,
        native_unit_of_measurement=UnitOfMass.KILOGRAMS,
        state_class=SensorStateClass.TOTAL_INCREASING,
    ),
    _flow("mflow1"),
    # A code, so there is nothing to average. The phase below shows it as text
    _live("mregstatus", entity_registry_enabled_default=False),
)

# Only for models with a second exchanger, that is not the softliQ SE
SECOND_EXCHANGER_SENSORS = (
    _capacity("mRescapa2"),
    _percent("mresidcap2"),
    _flow("mflow2", entity_registry_enabled_default=False),
    _flow("mflowblend", entity_registry_enabled_default=False),
)

# Live values only some models send. mcountwatertank is called
# "Nachspeisemenge" in the app, mcurrent is unknown on the softliQ SE21.
OPTIONAL_SENSORS = (
    _live(
        "mcurrent",
        device_class=SensorDeviceClass.CURRENT,
        native_unit_of_measurement=UnitOfElectricCurrent.MILLIAMPERE,
        state_class=SensorStateClass.MEASUREMENT,
    ),
    _water_counter("mcountwater1", UnitOfVolume.CUBIC_METERS),
    _water_counter("mcountwater2", UnitOfVolume.CUBIC_METERS),
    _water_counter("mcountwatertank", UnitOfVolume.LITERS),
    _live(
        "mmaint",
        device_class=SensorDeviceClass.DURATION,
        native_unit_of_measurement=UnitOfTime.DAYS,
    ),
    _live(
        "mhardsoftw",
        native_unit_of_measurement=HARDNESS,
        state_class=SensorStateClass.MEASUREMENT,
    ),
    _percent("mlifeadsorb"),
    _flow("mflowmax"),
    _live("mendreg1"),
    _live("mendreg2"),
    _percent("mregpercent1", entity_registry_enabled_default=False),
    _live(
        "mremregstep",
        state_class=SensorStateClass.MEASUREMENT,
        entity_registry_enabled_default=False,
    ),
)


def _setting(
    key: str, value: Callable[[dict[str, Any]], Any] | str, **more: Any
) -> GruenbeckSensorDescription:
    """Return the sensor of a setting: its name in the cloud, or a function."""
    get = value if callable(value) else lambda settings: _first(settings, value)
    return GruenbeckSensorDescription(
        key=key,
        source="_parameters",
        entity_category=EntityCategory.DIAGNOSTIC,
        value=lambda c: get(c.data["_parameters"]),
        **more,
    )


def _yesterday(
    key: str,
    source: str,
    device_class: SensorDeviceClass,
    unit: str,
    field: str = "value",
) -> GruenbeckSensorDescription:
    """Return the sensor of a daily value, the last days as attribute."""
    return GruenbeckSensorDescription(
        key=key,
        source=source,
        device_class=device_class,
        native_unit_of_measurement=unit,
        value=lambda c: _yesterday_value(c.data[source], field),
        attributes=lambda data: {"daily": _recent_entries(data.get(source), field)},
    )


# From the endpoints that are read once an hour, created if they answered
CLOUD_SENSORS = (
    GruenbeckSensorDescription(
        key="regeneration_phase",
        source="mregstatus",
        device_class=SensorDeviceClass.ENUM,
        options=list(dict.fromkeys([*REGENERATION_STEPS.values(), "other"])),
        value=lambda c: _regeneration_phase(c.data.get("mregstatus")),
        attributes=lambda data: {"raw_value": data.get("mregstatus")},
    ),
    GruenbeckSensorDescription(
        key="next_regeneration_window",
        source="_parameters",
        device_class=SensorDeviceClass.TIMESTAMP,
        value=lambda c: _next_regeneration_window(c.data["_parameters"]),
    ),
    GruenbeckSensorDescription(
        key="startup",
        source="_info",
        device_class=SensorDeviceClass.DATE,
        entity_category=EntityCategory.DIAGNOSTIC,
        value=lambda c: _parse_date(_first(c.data["_info"], "startUp", "startup")),
    ),
    GruenbeckSensorDescription(
        key="software_version",
        source="_info",
        entity_category=EntityCategory.DIAGNOSTIC,
        value=lambda c: _first(c.data["_info"], "swVersion", "softwareVersion"),
    ),
    GruenbeckSensorDescription(
        key="last_error",
        source="_info",
        value=lambda c: _latest_error(c.data["_info"]),
        attributes=lambda data: {"errors": (data.get("_info") or {}).get("errors")},
    ),
    _setting("raw_water_hardness", "prawhard", native_unit_of_measurement=HARDNESS),
    _setting("soft_water_hardness", "psetsoft", native_unit_of_measurement=HARDNESS),
    _setting("regeneration_time", _regeneration_times),
    _setting(
        "maintenance_interval",
        "pmaintint",
        device_class=SensorDeviceClass.DURATION,
        native_unit_of_measurement=UnitOfTime.DAYS,
    ),
    _setting(
        "nominal_flow",
        "pnomflow",
        device_class=SensorDeviceClass.VOLUME_FLOW_RATE,
        native_unit_of_measurement=UnitOfVolumeFlowRate.CUBIC_METERS_PER_HOUR,
    ),
    _yesterday(
        "water_yesterday", "_water", SensorDeviceClass.WATER, UnitOfVolume.LITERS
    ),
    _yesterday(
        "lime_retained_yesterday",
        "_water",
        SensorDeviceClass.WEIGHT,
        UnitOfMass.GRAMS,
        "limeRetained",
    ),
    _yesterday("salt_yesterday", "_salt", SensorDeviceClass.WEIGHT, UnitOfMass.GRAMS),
)


def _next_service(kind: str) -> tuple[GruenbeckSensorDescription, ...]:
    """Return the date of the next maintenance or inspection and the days left."""

    def days_left(coordinator: Coordinator) -> int | None:
        due = coordinator.next_service_date(kind)
        return None if due is None else (due - dt_util.now().date()).days

    return (
        GruenbeckSensorDescription(
            key=f"next_{kind}",
            device_class=SensorDeviceClass.DATE,
            value=lambda c: c.next_service_date(kind),
        ),
        # Negative when overdue
        GruenbeckSensorDescription(
            key=f"{kind}_days_remaining",
            device_class=SensorDeviceClass.DURATION,
            native_unit_of_measurement=UnitOfTime.DAYS,
            icon="mdi:calendar-clock",
            value=days_left,
        ),
    )


# What the integration itself knows
OWN_SENSORS = (
    # Standing still for hours although water is used: the cloud is frozen
    GruenbeckSensorDescription(
        key="data_last_changed",
        device_class=SensorDeviceClass.TIMESTAMP,
        entity_category=EntityCategory.DIAGNOSTIC,
        value=lambda c: c.last_data_change,
    ),
    GruenbeckSensorDescription(
        key="last_poll",
        device_class=SensorDeviceClass.TIMESTAMP,
        entity_category=EntityCategory.DIAGNOSTIC,
        value=lambda c: c.last_poll,
    ),
    *_next_service("maintenance"),
    *_next_service("inspection"),
)


async def async_setup_entry(
    hass: HomeAssistant, entry: ConfigEntry, async_add_entities: AddEntitiesCallback
) -> None:
    """Add the sensors this softener has data for."""
    coordinator: GruenbeckDataUpdateCoordinator = hass.data[DOMAIN][entry.entry_id]
    data = coordinator.data

    optional = OPTIONAL_SENSORS
    if coordinator.features.second_exchanger:
        optional = SECOND_EXCHANGER_SENSORS + optional
    # Early versions created these for every model
    registry = er.async_get(hass)
    for description in optional:
        unique_id = f"{coordinator.device_id}_{description.key}"
        old = registry.async_get_entity_id("sensor", DOMAIN, unique_id)
        if old and description.key not in data:
            registry.async_remove(old)

    descriptions = [
        *LIVE_SENSORS,
        *(d for d in optional if d.key in data),
        *(d for d in CLOUD_SENSORS if data.get(d.source) is not None),
        *OWN_SENSORS,
    ]
    kinds: list[type[GruenbeckEntity]] = [
        GruenbeckCalculatedWaterConsumptionSensor,
        GruenbeckWaterMeterSensor,
        GruenbeckSaltTotalSensor,
        GruenbeckAverageFlowSensor,
        GruenbeckSettingChangesSensor,
        GruenbeckLastRegenerationSensor,
    ]
    if data.get("_water") is not None:
        kinds += [GruenbeckWaterTotalSensor, GruenbeckLimeTotalSensor]
    async_add_entities(
        [GruenbeckSensor(coordinator, d) for d in descriptions]
        + [kind(coordinator) for kind in kinds]
    )


class GruenbeckSensor(GruenbeckEntity, SensorEntity):
    """A sensor from one of the tables."""

    entity_description: GruenbeckSensorDescription

    def __init__(
        self, coordinator: Coordinator, description: GruenbeckSensorDescription
    ) -> None:
        """Take key, unit and classes from the table."""
        self.entity_description = description
        super().__init__(coordinator, description.key)

    @property
    def native_value(self) -> Any:
        """Return the value."""
        if self.entity_description.value is None:
            return self.coordinator.data.get(self.entity_key)
        return self.entity_description.value(self.coordinator)

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        """Return the description and what else the table adds."""
        attributes = super().extra_state_attributes
        if self.entity_description.attributes is not None:
            attributes |= self.entity_description.attributes(self.coordinator.data)
        return attributes


class CapacityDecrease:
    """Water used between two polls, from the capacity that is left.

    The softener has no counter in litres, but the litres left until the next
    regeneration go down with every litre used.
    """

    def __init__(self) -> None:
        """Start without a previous poll."""
        self._last: dict[str, float] = {}

    def used(self, data: dict[str, Any] | None) -> float | None:
        """Return the litres since the last call, None without a comparison."""
        litres = None
        for key in ("mrescapa1", "mRescapa2"):
            try:
                left = float((data or {}).get(key))
            except (TypeError, ValueError):
                continue
            # 0 during a regeneration and while the softener is offline
            if left <= 0:
                continue
            if (last := self._last.get(key)) is not None:
                # More than before: it was regenerated in between
                litres = (litres or 0) + max(0, last - left)
            self._last[key] = left
        return litres


class GruenbeckCalculatedWaterConsumptionSensor(
    GruenbeckEntity, RestoreEntity, SensorEntity
):
    """All soft water used so far, for the energy dashboard."""

    _attr_device_class = SensorDeviceClass.WATER
    _attr_native_unit_of_measurement = UnitOfVolume.LITERS
    _attr_state_class = SensorStateClass.TOTAL_INCREASING

    def __init__(self, coordinator: Coordinator) -> None:
        """Prepare counting; the total so far is loaded later."""
        super().__init__(coordinator, "calculated_water_consumption")
        self._capacity = CapacityDecrease()
        # The poll of the setup is the start, so nothing is lost until the next
        self._capacity.used(coordinator.data)
        self._total: float | None = None
        self._store: Store[dict[str, float]] = Store(
            coordinator.hass, 1, f"{DOMAIN}_{coordinator.device_id}_water_consumption"
        )

    async def async_added_to_hass(self) -> None:
        """Go on with the higher one of stored total and last state.

        After a crash one of them can be older, and a total must not go down.
        """
        await super().async_added_to_hass()
        stored = (await self._store.async_load() or {}).get("state")
        state = await self.async_get_last_state()
        known = [0.0]
        for value in (stored, state and state.state):
            try:
                known.append(float(value))
            except (TypeError, ValueError):
                continue
        self._total = self.coordinator.calculated_water_l = max(known)
        if len(known) > 1:
            await self._store.async_save({"state": self._total})
        if self.coordinator.meter_offset_l is not None:
            # The reading of the water meter is known now, too
            self.coordinator.async_update_listeners()

    @property
    def native_value(self) -> float | None:
        """Return the total in litres."""
        return None if self._total is None else round(self._total, 1)

    @callback
    def _handle_coordinator_update(self) -> None:
        """Add what was used since the last poll."""
        if self._total is None:
            return
        if used := self._capacity.used(self.coordinator.data):
            self._total += used
            self.coordinator.calculated_water_l = self._total
            self.hass.async_create_task(self._store.async_save({"state": self._total}))
        super()._handle_coordinator_update()


class GruenbeckWaterMeterSensor(GruenbeckEntity, SensorEntity):
    """The reading of the real water meter, from the calculated consumption.

    Shows the calculated consumption plus the difference remembered at the
    last adjustment. It is deliberately no statistics sensor: a meter that
    was exchanged or re-adjusted makes it jump, which must not count as
    consumption. Unknown until the meter was adjusted once.
    """

    _attr_device_class = SensorDeviceClass.WATER
    _attr_native_unit_of_measurement = UnitOfVolume.CUBIC_METERS
    _attr_suggested_display_precision = 3
    _attr_icon = "mdi:counter"
    # The adjustments are kept in the store, not in the history
    _unrecorded_attributes = frozenset({"description", "adjustments"})

    def __init__(self, coordinator: Coordinator) -> None:
        """Initialize the water meter sensor."""
        super().__init__(coordinator, "water_meter")

    @property
    def native_value(self) -> float | None:
        """Return the meter reading in m³."""
        return self.coordinator.water_meter_reading()

    @property
    def extra_state_attributes(self) -> dict[str, Any] | None:
        """Return the description and the adjustments, newest first."""
        attributes = super().extra_state_attributes
        log = self.coordinator.meter_adjustments
        if log:
            attributes["last_adjustment"] = log[0].get("time")
            if log[0].get("deviation_m3") is not None:
                attributes["last_deviation"] = log[0]["deviation_m3"]
            attributes["adjustments"] = list(log)
        return attributes or None


class GruenbeckDailyTotalSensor(GruenbeckEntity, SensorEntity):
    """Running total in kg, from daily gram values of the cloud.

    The cloud only returns completed days and drops old ones, so every day
    is counted once and remembered. A day whose value grows later is
    counted with the difference. The remembered days are also available
    through coordinator.daily_values(), e.g. for charts.
    """

    # Entity key, cloud list, field of a daily entry, coordinator attribute
    KEY = ""
    SOURCE = ""
    FIELD = "value"
    DAYS_ATTR = ""

    _attr_device_class = SensorDeviceClass.WEIGHT
    _attr_state_class = SensorStateClass.TOTAL_INCREASING
    _attr_native_unit_of_measurement = UnitOfMass.KILOGRAMS
    _attr_suggested_display_precision = 2
    # The daily values are kept in the store, not in the history
    _unrecorded_attributes = frozenset({"description", "last_day"})

    # Days are kept a bit longer than a year
    KEEP_DAYS = 400

    def __init__(self, coordinator: Coordinator) -> None:
        """Initialize the total sensor."""
        super().__init__(coordinator, self.KEY)
        self._total: float = 0.0  # grams
        self._days: dict[str, float] = {}  # ISO date -> grams
        self._store: Store | None = None
        self._loaded = False

    async def async_added_to_hass(self) -> None:
        """Load the counted days and pick up the current cloud values."""
        await super().async_added_to_hass()
        self._store = Store(
            self.hass, 1, f"{DOMAIN}_{self.coordinator.device_id}_{self.KEY}"
        )
        stored = await self._store.async_load() or {}
        try:
            self._total = float(stored.get("total") or 0)
        except (TypeError, ValueError):
            self._total = 0.0
        days = stored.get("days")
        self._days = dict(days) if isinstance(days, dict) else {}
        self._loaded = True
        setattr(self.coordinator, self.DAYS_ATTR, self._days)
        self._count_new_days()
        self.async_write_ha_state()

    @property
    def native_value(self) -> float | None:
        """Return the total in kg, unknown until a first daily value arrived."""
        if not self._loaded or not self._days:
            return None
        return round(self._total / 1000, 3)

    @property
    def extra_state_attributes(self) -> dict[str, Any] | None:
        """Return the description and the last counted day."""
        attributes = super().extra_state_attributes
        if self._days:
            attributes["last_day"] = max(self._days)
        return attributes or None

    @callback
    def _handle_coordinator_update(self) -> None:
        """Count new daily values."""
        if self._loaded:
            self._count_new_days()
        super()._handle_coordinator_update()

    def _count_new_days(self) -> None:
        """Add days not counted yet, and growth of days already counted."""
        entries = (self.coordinator.data or {}).get(self.SOURCE)
        if not isinstance(entries, list):
            return
        changed = False
        for entry in entries:
            if not isinstance(entry, dict):
                continue
            day = str(entry.get("date") or "")[:10]
            try:
                date.fromisoformat(day)
                value = float(entry.get(self.FIELD) or 0)
            except (TypeError, ValueError):
                continue
            counted = self._days.get(day)
            if counted is None or value > counted:
                self._total += value - (counted or 0)
                self._days[day] = value
                changed = True
        if not changed:
            return
        oldest = (dt_util.now().date() - timedelta(days=self.KEEP_DAYS)).isoformat()
        for day in [d for d in self._days if d < oldest]:
            del self._days[day]
        if self._store is not None:
            self.hass.async_create_task(
                self._store.async_save({"total": self._total, "days": self._days})
            )


class GruenbeckSaltTotalSensor(GruenbeckDailyTotalSensor):
    """Running total of salt."""

    KEY = "salt_total"
    SOURCE = "_salt"
    DAYS_ATTR = "salt_days"


class GruenbeckWaterTotalSensor(GruenbeckDailyTotalSensor):
    """Running total of water in litres, from the daily cloud values.

    A cross-check for the calculated water consumption, one day late.
    """

    KEY = "water_total"
    SOURCE = "_water"
    DAYS_ATTR = "water_days"

    _attr_device_class = SensorDeviceClass.WATER
    _attr_native_unit_of_measurement = UnitOfVolume.LITERS
    _attr_suggested_display_precision = 0

    @property
    def native_value(self) -> float | None:
        """Return the total in litres, unknown until a first daily value arrived."""
        if not self._loaded or not self._days:
            return None
        return round(self._total)


class GruenbeckLimeTotalSensor(GruenbeckDailyTotalSensor):
    """Running total of the lime the softener retained."""

    KEY = "lime_total"
    SOURCE = "_water"
    FIELD = "limeRetained"
    DAYS_ATTR = "lime_days"


class GruenbeckAverageFlowSensor(GruenbeckEntity, SensorEntity):
    """Average flow between two polls, the volume as attribute."""

    _attr_device_class = SensorDeviceClass.VOLUME_FLOW_RATE
    _attr_native_unit_of_measurement = UnitOfVolumeFlowRate.LITERS_PER_MINUTE
    _attr_state_class = SensorStateClass.MEASUREMENT

    def __init__(self, coordinator: Coordinator) -> None:
        """Take the poll of the setup as the start."""
        super().__init__(coordinator, "average_flow_rate")
        self._capacity = CapacityDecrease()
        self._capacity.used(coordinator.data)
        self._last_poll = coordinator.last_poll
        self._used: float | None = None

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        """Return the description and the litres between the last polls."""
        return {**super().extra_state_attributes, "consumed_liters": self._used}

    @callback
    def _handle_coordinator_update(self) -> None:
        """Divide what was used by the time since the last poll.

        Updates without a poll, e.g. after a setting was changed or while the
        cloud is unreachable, say nothing about the flow.
        """
        poll = self.coordinator.last_poll
        if poll != self._last_poll:
            used = self._capacity.used(self.coordinator.data)
            if used is not None and self._last_poll is not None:
                minutes = (poll - self._last_poll).total_seconds() / 60
                self._used = round(used, 1)
                self._attr_native_value = round(used / minutes, 2)
            self._last_poll = poll
        super()._handle_coordinator_update()


class GruenbeckSettingChangesSensor(GruenbeckEntity, SensorEntity):
    """Time of the last changed setting, the changes as attribute.

    Helps to find out which cloud parameter belongs to an option in the app:
    change the option in the app, press "Fetch settings now" and look at
    the attribute.
    """

    _attr_device_class = SensorDeviceClass.TIMESTAMP
    _attr_entity_category = EntityCategory.DIAGNOSTIC
    _unrecorded_attributes = frozenset({"description", "changes"})

    def __init__(self, coordinator: Coordinator) -> None:
        """Initialize the sensor."""
        super().__init__(coordinator, "setting_changes")

    @property
    def native_value(self) -> datetime | None:
        """Return the time of the last recorded change."""
        changes = self.coordinator.setting_changes
        if not changes:
            return None
        return dt_util.parse_datetime(changes[0]["time"])

    @property
    def extra_state_attributes(self) -> dict[str, Any] | None:
        """Return the last changes."""
        attributes = super().extra_state_attributes
        return {
            **attributes,
            "changes": [
                f"{c['time'][:16].replace('T', ' ')} {c['key']}: "
                + (f"{c['old']} → {c['new']}" if "new" in c else "changed")
                for c in self.coordinator.setting_changes[:20]
            ],
        }


REGENERATION_HISTORY_SIZE = 20


class GruenbeckLastRegenerationSensor(GruenbeckEntity, RestoreEntity, SensorEntity):
    """Time of the last regeneration, detected from the regeneration counter.

    The cloud does not report this for the SE series, so the time is
    recorded when the counter increases (at polling resolution).
    """

    _attr_device_class = SensorDeviceClass.TIMESTAMP

    def __init__(self, coordinator: Coordinator) -> None:
        """Initialize the sensor."""
        super().__init__(coordinator, "last_regeneration")
        self._value: datetime | None = None
        self._last_count: int | None = None
        # Capacity seen at the last poll without regeneration
        self._last_capacity: tuple[Any, Any] | None = None
        self._history: list[dict[str, Any]] = []
        # Phases seen during the running regeneration: {"time", "phase"}
        self._steps: list[dict[str, Any]] = []
        self._was_regenerating = False

    async def async_added_to_hass(self) -> None:
        """Restore the previous value and counter."""
        await super().async_added_to_hass()
        if (state := await self.async_get_last_state()) is not None:
            self._value = dt_util.parse_datetime(state.state)
            try:
                self._last_count = int(state.attributes.get("regeneration_count"))
            except (TypeError, ValueError):
                self._last_count = None
            history = state.attributes.get("history")
            if isinstance(history, list):
                self._history = history[-REGENERATION_HISTORY_SIZE:]
        self._check_counter()

    @property
    def native_value(self) -> datetime | None:
        """Return the time of the last regeneration."""
        return self._value

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        """Return the counter used for the detection."""
        return {
            **super().extra_state_attributes,
            "regeneration_count": self._last_count,
            "history": self._history,
        }

    def _check_counter(self) -> None:
        """Record time and capacity when the regeneration counter increases."""
        data = self.coordinator.data or {}
        self._track_steps(data)
        try:
            count = int(data.get("mcountreg"))
        except (TypeError, ValueError):
            return
        if self._last_count is not None and count > self._last_count:
            self._value = dt_util.now()
            percent, liters = self._last_capacity or (None, None)
            entry = {
                "time": self._value.isoformat(timespec="minutes"),
                "capacity_percent": percent,
                "capacity_liters": liters,
            }
            # The phases the unit went through, as far as the polls saw them
            if self._steps:
                entry["steps"] = self._steps
                self._steps = []
            self._history.append(entry)
            self._history = self._history[-REGENERATION_HISTORY_SIZE:]
        self._last_count = count

        # Remember the capacity before a regeneration starts
        try:
            regenerating = int(data.get("mregstatus") or 0) != 0
            liters = float(data.get("mrescapa1"))
        except (TypeError, ValueError):
            return
        if not regenerating and liters > 0:
            self._last_capacity = (data.get("mresidcap1"), liters)

    def _track_steps(self, data: dict[str, Any]) -> None:
        """Remember each regeneration phase with the time it was first seen."""
        try:
            code = int(data.get("mregstatus") or 0)
        except (TypeError, ValueError):
            return
        if code == 0:
            self._was_regenerating = False
            return
        if not self._was_regenerating:
            # A new regeneration begins
            self._steps = []
            self._was_regenerating = True
        phase = REGENERATION_STEPS.get(code, "other")
        if not self._steps or self._steps[-1]["phase"] != phase:
            self._steps.append(
                {"time": dt_util.now().isoformat(timespec="minutes"), "phase": phase}
            )

    @callback
    def _handle_coordinator_update(self) -> None:
        """Handle updated data from the coordinator."""
        self._check_counter()
        self.async_write_ha_state()
