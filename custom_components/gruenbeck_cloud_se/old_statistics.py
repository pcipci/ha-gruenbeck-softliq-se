"""Long-term statistics of a former Grünbeck integration.

Home Assistant keeps the statistics of a deleted entity under its entity id. If
the entities of this integration get other ids, the old curves are still there,
but belong to nobody. This module finds them and puts their hours in front of
the curves of today. The old curves are only read, never changed or deleted.

Known are hagruenbeck_cloud (another domain, so always other ids) and earlier
setups of this integration, including the original by Sven Tiffe.
See docs/OLD_STATISTICS.md.
"""
from __future__ import annotations

import asyncio
import re
from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Any

from homeassistant.components import persistent_notification
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.event import async_track_time_interval
from homeassistant.helpers.storage import Store
from homeassistant.helpers.translation import async_get_translations
from homeassistant.util import dt as dt_util, slugify
from homeassistant.util.unit_conversion import (
    BaseUnitConverter,
    ElectricCurrentConverter,
    MassConverter,
    VolumeConverter,
    VolumeFlowRateConverter,
)

from .const import CONF_DEVICE_ID, DOMAIN, LOGGER

OTHER_DOMAIN = "gruenbeck_cloud"  # hagruenbeck_cloud by p0l0

_BEGINNING = dt_util.utc_from_timestamp(0)
_LANGUAGES = ("en", "de")
_CONVERTERS: tuple[type[BaseUnitConverter], ...] = (
    ElectricCurrentConverter,
    MassConverter,
    VolumeConverter,
    VolumeFlowRateConverter,
)

# After a new setup the first statistics of the new entities take up to five
# minutes, longer if the cloud does not answer
RETRY_INTERVAL = timedelta(minutes=2)
GIVE_UP_AFTER = timedelta(days=1)
RECORDER_TIMEOUT = 300  # seconds


@dataclass(frozen=True)
class Value:
    """A value with long-term statistics."""

    # Unit in which the integration of today provides the value
    unit: str | None
    # A running total (statistics with a sum) or a measurement (mean)
    total: bool = False
    # Its name in the original integration 0.1.x (English only)
    first_name: str | None = None
    # Unit the original gave the same number from the cloud, if different
    first_unit: str | None = None


VALUES: dict[str, Value] = {
    "mresidcap1": Value("%", first_name="Exchanger 1 Remaining Capacity Percent"),
    "mresidcap2": Value("%", first_name="Exchanger 2 Remaining Capacity Percent"),
    "mcountreg": Value(None, True, "Regeneration Count"),
    "msaltusage": Value("kg", True, "Salt Usage"),
    "mflow1": Value("L/min", False, "Exchanger 1 Flow Rate", "m³/h"),
    "mflow2": Value("L/min", False, "Exchanger 2 Flow Rate", "m³/h"),
    "mflowblend": Value("L/min", False, "Blended Flow Rate", "m³/h"),
    "calculated_water_consumption": Value("L", True, "Calculated Water Consumption"),
    "average_flow_rate": Value("L/min"),
    "water_total": Value("L", True),
    "salt_total": Value("kg", True),
    "lime_total": Value("kg", True),
    "mcurrent": Value("mA"),
    "mcountwater1": Value("m³", True),
    "mcountwater2": Value("m³", True),
    "mcountwatertank": Value("L", True),
    "mhardsoftw": Value("°dH"),
    "mlifeadsorb": Value("%"),
    "mflowmax": Value("L/min"),
    "mregpercent1": Value("%"),
    "mremregstep": Value(None),
}


@dataclass(frozen=True)
class OtherValue:
    """A value of hagruenbeck_cloud that has long-term statistics."""

    key: str
    unit: str
    names: tuple[str, str]


# Both integrations pass on the same number from the cloud, but do not always
# agree about its unit. The number counts.
OTHER_VALUES: dict[str, OtherValue] = {
    "soft_water_quantity": OtherValue(
        "mcountwater1", "L", ("Soft Water Quantity", "Weichwasserverbrauch")
    ),
    "soft_water_quantity_2": OtherValue(
        "mcountwater2",
        "L",
        ("Soft Water Quantity Exchanger 2", "Weichwasserverbrauch Austauscher 2"),
    ),
    "salt_consumption": OtherValue(
        "msaltusage", "kg", ("Salt Consumption", "Salzverbrauch")
    ),
}


@dataclass(frozen=True)
class OldCurve:
    """Statistics of a former entity, for one value of today."""

    key: str
    statistic_id: str
    # Unit of the number from the cloud in the former integration
    unit: str | None
    metadata: dict[str, Any]
    since: datetime
    until: datetime


@dataclass(frozen=True)
class Taken:
    """The outcome for one old curve."""

    entity_id: str
    old: OldCurve
    # False: the entity of today has no statistics yet, try again later
    done: bool


def has_recorder(hass: HomeAssistant) -> bool:
    """Return whether Home Assistant records statistics."""
    return "recorder" in hass.config.components


# ---------------------------------------------------------------- finding


async def async_find_old(
    hass: HomeAssistant, device_id: str, serial: str | None
) -> list[OldCurve]:
    """Return the curves former entities of this softener left behind.

    The newest curve of a value comes first.
    """
    if not has_recorder(hass):
        return []
    from homeassistant.components.recorder import get_instance
    from homeassistant.components.recorder.statistics import get_metadata

    execute = get_instance(hass).async_add_executor_job
    metadata = {
        statistic_id: dict(meta)
        for statistic_id, (_id, meta) in (await execute(get_metadata, hass)).items()
        if statistic_id.startswith("sensor.")
    }
    sources = _from_registry(hass, device_id, serial)
    by_name = await _async_name_matcher(hass, device_id)
    registry = er.async_get(hass)
    for statistic_id in metadata:
        if (
            statistic_id not in sources
            and registry.async_get(statistic_id) is None
            and hass.states.get(statistic_id) is None
        ):
            sources[statistic_id] = by_name(statistic_id)

    curves = []
    for statistic_id, source in sources.items():
        if source is None or (meta := metadata.get(statistic_id)) is None:
            continue
        key, unit = source
        if _factor(meta.get("unit_of_measurement"), unit) is None:
            continue
        # has_mean: before Home Assistant 2025.4
        measured = bool(meta.get("mean_type") or meta.get("has_mean"))
        if not measured and not (VALUES[key].total and meta.get("has_sum")):
            continue
        span = await execute(_span, hass, statistic_id)
        if span is not None:
            curves.append(OldCurve(key, statistic_id, unit, meta, *span))
    curves.sort(key=lambda c: c.until, reverse=True)
    return curves


def _from_registry(
    hass: HomeAssistant, device_id: str, serial: str | None
) -> dict[str, tuple[str, str | None] | None]:
    """Return what the entity registry knows about former entities.

    It remembers deleted entities for 30 days, also under an id chosen by the
    user. None marks curves that must not be taken: those of other softeners
    and of the entities of today.
    """
    registry = er.async_get(hass)
    serials = {s for s in (serial, device_id.rsplit("/", 1)[-1]) if s}
    found: dict[str, tuple[str, str | None] | None] = {}
    for entity in (*registry.deleted_entities.values(), *registry.entities.values()):
        if entity.domain != "sensor":
            continue
        unique_id = str(entity.unique_id)
        if entity.platform == OTHER_DOMAIN:
            source = None
            for own in serials:
                other = OTHER_VALUES.get(unique_id.removeprefix(f"{own}_"))
                if other is not None and unique_id.startswith(f"{own}_"):
                    source = (other.key, other.unit)
            found[entity.entity_id] = source
        elif entity.platform == DOMAIN:
            # The same entity gets its former id back by itself. Until then
            # its curve is not left behind.
            found[entity.entity_id] = None
    return found


async def _async_name_matcher(
    hass: HomeAssistant, device_id: str
) -> Callable[[str], tuple[str, str | None] | None]:
    """Return a function that recognizes the default ids of former entities."""
    own: dict[str, tuple[str, str | None]] = {}
    for language in _LANGUAGES:
        texts = await async_get_translations(hass, language, "entity", {DOMAIN})
        for key, value in VALUES.items():
            name = texts.get(f"component.{DOMAIN}.entity.sensor.{key}.name")
            if name:
                own[slugify(name)] = (key, value.unit)
    for key, value in VALUES.items():
        if value.first_name:
            unit = value.first_unit or value.unit
            own[f"softliq_se_{slugify(value.first_name)}"] = (key, unit)
    other = {
        slugify(name): (value.key, value.unit)
        for value in OTHER_VALUES.values()
        for name in value.names
    }
    # hagruenbeck_cloud names the device like the cloud: softliQ.SE/<serial>
    other_device = f"{slugify(device_id)}_"
    # Our ids do not tell which softener they belong to
    only_one = all(
        entry.data.get(CONF_DEVICE_ID) == device_id
        for entry in hass.config_entries.async_entries(DOMAIN)
    )
    own_device = re.compile(r"(^|_)(gr(u|ue)nbeck|softliq|s[de]\d\d)_")

    def match(statistic_id: str) -> tuple[str, str | None] | None:
        # Home Assistant numbers ids that were taken: ..._2
        name = statistic_id.removeprefix("sensor.")
        for candidate in (name, re.sub(r"_\d$", "", name)):
            _, found, value = candidate.partition(other_device)
            if found:
                if value in other:
                    return other[value]
            elif only_one and own_device.search(candidate):
                endings = [e for e in own if candidate.endswith(f"_{e}")]
                if endings:
                    return own[max(endings, key=len)]
        return None

    return match


# ---------------------------------------------------------------- reading


def _factor(from_unit: str | None, to_unit: str | None) -> float | None:
    """Return the factor between two units, None if they do not fit."""
    if from_unit == to_unit:
        return 1.0
    for converter in _CONVERTERS:
        if {from_unit, to_unit} <= converter.VALID_UNITS:
            return converter.convert(1.0, from_unit, to_unit)
    return None


def _rows(
    hass: HomeAssistant,
    statistic_id: str,
    unit: str | None,
    period: str = "hour",
    until: datetime | None = None,
) -> list[dict[str, Any]]:
    """Return the statistics of an id, in the given unit."""
    from homeassistant.components.recorder.statistics import statistics_during_period

    units = {
        str(c.UNIT_CLASS): unit for c in _CONVERTERS if unit in c.VALID_UNITS
    }
    return statistics_during_period(
        hass,
        _BEGINNING,
        until,
        {statistic_id},
        period,
        units,
        {"mean", "min", "max", "state", "sum"},
    ).get(statistic_id, [])


def _start(row: dict[str, Any]) -> datetime:
    return dt_util.utc_from_timestamp(row["start"])


def _span(hass: HomeAssistant, statistic_id: str) -> tuple[datetime, datetime] | None:
    """Return the first and the last hour of a curve."""
    rows = _rows(hass, statistic_id, None)
    return (_start(rows[0]), _start(rows[-1])) if rows else None


def _first_row(
    hass: HomeAssistant, statistic_id: str, unit: str | None
) -> tuple[datetime, dict[str, Any]] | None:
    """Return the first hour of a curve and its values.

    The current hour is not summarized yet, so the five minute values count too.
    """
    for period in ("hour", "5minute"):
        if rows := _rows(hass, statistic_id, unit, period):
            return _start(rows[0]).replace(minute=0, second=0, microsecond=0), rows[0]
    return None


def _as_total(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Return a counter recorded as a measurement as a running total.

    hagruenbeck_cloud has no total for the salt, only mean, min and max of the
    counter. The counter only grows, so max is its reading at the end of the hour.
    """
    out: list[dict[str, Any]] = []
    total = 0.0
    last: float | None = None
    for row in rows:
        reading = row.get("max")
        if reading is None:
            continue
        if last is not None:
            # A counter starting over, with the tolerance of Home Assistant
            total += reading if reading < 0.9 * last else max(0.0, reading - last)
        last = reading
        out.append({"start": row["start"], "state": reading, "sum": total})
    return out


# ---------------------------------------------------------------- taking over


async def async_take_over(
    hass: HomeAssistant, device_id: str, serial: str | None
) -> list[Taken]:
    """Put the hours of old curves in front of the curves of today.

    Only hours before the first one of today are taken. A second run therefore
    finds nothing to do, and an even older curve goes in front of the last one.
    """
    registry = er.async_get(hass)
    result = []
    for old in await async_find_old(hass, device_id, serial):
        entity_id = registry.async_get_entity_id(
            "sensor", DOMAIN, f"{device_id}_{old.key}"
        )
        if entity_id is None or registry.async_get(entity_id).disabled:
            continue
        try:
            done = await _async_take(hass, entity_id, old)
        except Exception:  # noqa: BLE001 - one curve must not stop the others
            LOGGER.exception("Taking over %s failed", old.statistic_id)
            continue
        if done is not None:
            result.append(Taken(entity_id, old, done))
    return result


async def async_find_left(
    hass: HomeAssistant, device_id: str, serial: str | None, setup: bool = False
) -> list[OldCurve]:
    """Return the old curves with hours that were not taken over yet.

    During setup there are no entities yet, but Home Assistant may remember
    them, with their ids and curves, from an earlier setup.
    """
    if not (curves := await async_find_old(hass, device_id, serial)):
        return []
    from homeassistant.components.recorder import get_instance

    registry = er.async_get(hass)
    entity_ids = {
        str(e.unique_id): e.entity_id
        for e in (registry.deleted_entities if setup else registry.entities).values()
        if e.platform == DOMAIN and e.domain == "sensor" and not e.disabled_by
    }
    left = []
    begins: dict[str, datetime] = {}
    for old in curves:
        entity_id = entity_ids.get(f"{device_id}_{old.key}")
        if entity_id is None and not setup:
            continue
        if old.key not in begins:
            first = entity_id and await get_instance(hass).async_add_executor_job(
                _first_row, hass, entity_id, None
            )
            begins[old.key] = first[0] if first else dt_util.utcnow()
        # Of several curves the newest goes first, the others in front of it
        if old.since < begins[old.key]:
            left.append(old)
            begins[old.key] = old.since
    return left


async def _async_take(
    hass: HomeAssistant, entity_id: str, old: OldCurve
) -> bool | None:
    """Take over one curve: True done, False too early, None nothing to do."""
    from homeassistant.components.recorder import get_instance
    from homeassistant.components.recorder.statistics import (
        async_import_statistics,
        get_metadata,
    )

    recorder = get_instance(hass)
    execute = recorder.async_add_executor_job
    value = VALUES[old.key]
    found = await execute(lambda: get_metadata(hass, statistic_ids={entity_id}))
    if entity_id not in found:
        return False
    metadata = dict(found[entity_id][1])
    unit = metadata.get("unit_of_measurement")
    if bool(metadata.get("has_sum")) is not value.total:
        return None
    first = await execute(_first_row, hass, entity_id, unit)
    if first is None:
        return False
    begin, first_row = first

    old_unit = old.metadata.get("unit_of_measurement")
    to_number = _factor(old_unit, old.unit)
    to_today = _factor(value.unit, unit)
    if to_number is None or to_today is None:
        return None
    rows = await execute(_rows, hass, old.statistic_id, old_unit, "hour", begin)
    fields = ("mean", "min", "max")
    if value.total:
        fields = ("state", "sum")
        if not old.metadata.get("has_sum"):
            rows = _as_total(rows)
    hours = [
        {
            "start": _start(row),
            **{f: row[f] * to_number * to_today for f in fields},
        }
        for row in rows
        if _start(row) < begin and all(row.get(f) is not None for f in fields)
    ]
    if not hours:
        return None

    async_import_statistics(hass, metadata, hours)
    if value.total:
        # Today's total began at zero. It goes on from the end of the old one,
        # plus what the counter of the softener counted in between.
        shift = hours[-1]["sum"]
        if first_row.get("state") is not None and first_row.get("sum") is not None:
            zero = first_row["state"] - first_row["sum"]
            shift += max(0.0, zero - hours[-1]["state"])
        recorder.async_adjust_statistics(entity_id, begin, shift, unit)
    await _async_recorder_done(hass)
    LOGGER.info(
        "Took over %s hours of %s for %s", len(hours), old.statistic_id, entity_id
    )
    return True


async def _async_recorder_done(hass: HomeAssistant) -> None:
    """Wait until the recorder has worked off its queue."""
    from homeassistant.components.recorder import get_instance

    done = asyncio.Event()
    get_instance(hass).async_clear_statistics(
        [], on_done=lambda: hass.loop.call_soon_threadsafe(done.set)
    )
    async with asyncio.timeout(RECORDER_TIMEOUT):
        await done.wait()


# ---------------------------------------------------------------- after setup


def _store(hass: HomeAssistant, device_id: str) -> Store:
    return Store(hass, 1, f"{DOMAIN}_{device_id}_old_statistics")


async def async_request(hass: HomeAssistant, device_id: str, wanted: bool) -> None:
    """Remember whether to take over old curves once the entities are there."""
    data = {"since": dt_util.utcnow().isoformat(), "taken": []} if wanted else {}
    await _store(hass, device_id).async_save(data)


async def async_start(
    hass: HomeAssistant, entry: ConfigEntry, device_id: str, serial: str | None
) -> None:
    """Carry out a remembered take-over, as soon as each entity has statistics."""
    store = _store(hass, device_id)
    data = await store.async_load() or {}
    since = dt_util.parse_datetime(data.get("since") or "")
    if since is None or not has_recorder(hass):
        return
    taken: list[str] = list(data.get("taken") or [])
    lock = asyncio.Lock()

    async def attempt(_now: datetime | None = None) -> None:
        if lock.locked():
            return
        async with lock:
            result = await async_take_over(hass, device_id, serial)
            taken.extend(t.entity_id for t in result if t.done)
            waiting = any(not t.done for t in result)
            if waiting and dt_util.utcnow() - since < GIVE_UP_AFTER:
                if any(t.done for t in result):
                    await store.async_save({**data, "taken": taken})
                return
            stop()
            await store.async_save({})
            if taken:
                _notify(hass, device_id, list(dict.fromkeys(taken)))

    @callback
    def stop() -> None:
        nonlocal unsubscribe
        if unsubscribe is not None:
            unsubscribe()
            unsubscribe = None

    unsubscribe = async_track_time_interval(hass, attempt, RETRY_INTERVAL)
    entry.async_on_unload(stop)


def _notify(hass: HomeAssistant, device_id: str, entity_ids: list[str]) -> None:
    """Tell which curves go on."""
    if (hass.config.language or "en")[:2] == "de":
        title = "Grünbeck: alte Statistik übernommen"
        text = "Diese Werte führen ihre alten Langzeitkurven weiter:"
    else:
        title = "Grünbeck: old statistics taken over"
        text = "These values continue their old long-term curves:"
    persistent_notification.async_create(
        hass,
        "\n".join([text, "", *(f"- {_name(hass, e)}" for e in entity_ids)]),
        title,
        f"{DOMAIN}_{slugify(device_id)}_old_statistics",
    )


def _name(hass: HomeAssistant, entity_id: str) -> str:
    state = hass.states.get(entity_id)
    return state.name if state else entity_id


def describe(hass: HomeAssistant, curves: list[OldCurve]) -> str:
    """Return the old curves as a Markdown list, with their period."""

    def day(when: datetime) -> str:
        local = dt_util.as_local(when)
        german = (hass.config.language or "en")[:2] == "de"
        return local.strftime("%d.%m.%Y" if german else "%Y-%m-%d")

    return "\n".join(
        f"- `{c.statistic_id}` ({day(c.since)} – {day(c.until)})"
        for c in sorted(curves, key=lambda c: c.statistic_id)
    )
