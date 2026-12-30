"""Binary sensors: error, salt warning, regeneration, frozen data."""

from __future__ import annotations

from datetime import timedelta
from typing import Any

from homeassistant.components.binary_sensor import (
    BinarySensorDeviceClass,
    BinarySensorEntity,
)
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import EntityCategory
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.restore_state import RestoreEntity
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.util import dt as dt_util

from .const import DOMAIN
from .coordinator import GruenbeckDataUpdateCoordinator
from .entity import GruenbeckEntity
from .sensor import _latest_error


async def async_setup_entry(
    hass: HomeAssistant, entry: ConfigEntry, async_add_entities: AddEntitiesCallback
) -> None:
    """Add the binary sensors this model has."""
    coordinator: GruenbeckDataUpdateCoordinator = hass.data[DOMAIN][entry.entry_id]
    kinds = [
        GruenbeckErrorBinarySensor,
        GruenbeckRegenerationRunningBinarySensor,
        GruenbeckNoDataChangeBinarySensor,
    ]
    # The softliQ SE18 does not measure the salt
    if coordinator.features.salt_sensor:
        kinds.append(GruenbeckSaltWarningBinarySensor)
    async_add_entities(kind(coordinator) for kind in kinds)


class GruenbeckBinarySensor(GruenbeckEntity, BinarySensorEntity):
    """A binary sensor; the subclasses say under which key."""

    KEY = ""

    def __init__(self, coordinator: GruenbeckDataUpdateCoordinator) -> None:
        """Create the sensor with its key."""
        super().__init__(coordinator, self.KEY)


class GruenbeckErrorBinarySensor(GruenbeckBinarySensor):
    """On while the softener reports an error."""

    KEY = "has_error"
    _attr_device_class = BinarySensorDeviceClass.PROBLEM

    @property
    def is_on(self) -> bool | None:
        """Return the error flag of the softener."""
        return self.coordinator.data.get("hasError")

    @property
    def extra_state_attributes(self) -> dict[str, Any] | None:
        """Return the text of the last error, e.g. for notifications."""
        attributes = super().extra_state_attributes
        info = (self.coordinator.data or {}).get("_info")
        return {**attributes, "last_error": _latest_error(info)}


class GruenbeckSaltWarningBinarySensor(GruenbeckBinarySensor, RestoreEntity):
    """On while the softener asks for salt.

    The warning going away means that salt was refilled; the coordinator
    keeps those times (also the ones entered by hand) and the sensor shows
    them in the refills attribute.
    """

    KEY = "salt_warning"
    _attr_device_class = BinarySensorDeviceClass.PROBLEM
    _was_on: bool | None = None

    async def async_added_to_hass(self) -> None:
        """Restore the refill times of earlier versions and the last state."""
        await super().async_added_to_hass()
        if (state := await self.async_get_last_state()) is not None:
            refills = state.attributes.get("refills")
            if not self.coordinator.salt_refills:
                self.coordinator.restore_salt_refills(refills)
            if state.state in ("on", "off"):
                self._was_on = state.state == "on"
        self._track()

    def _track(self) -> None:
        """Record the time when the warning goes away."""
        on = self.is_on
        if on is None:
            return
        # Set first: recording updates all entities, this one included
        was_on, self._was_on = self._was_on, on
        if was_on and not on:
            self.coordinator.record_salt_refill()

    @callback
    def _handle_coordinator_update(self) -> None:
        """Handle updated data from the coordinator."""
        self._track()
        super()._handle_coordinator_update()

    @property
    def is_on(self) -> bool | None:
        """Return True if the salt is low; the cloud says whether there is enough."""
        enough = self.coordinator.data.get("msaltrange")
        if enough is None:
            return None
        return enough is False

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        """Return the description and the refill times."""
        return {
            **super().extra_state_attributes,
            "refills": list(self.coordinator.salt_refills),
        }


class GruenbeckRegenerationRunningBinarySensor(GruenbeckBinarySensor):
    """Binary sensor showing a running regeneration (at polling resolution)."""

    KEY = "regeneration_running"
    _attr_device_class = BinarySensorDeviceClass.RUNNING

    @property
    def is_on(self) -> bool | None:
        """Return true if a regeneration step is active."""
        val = self.coordinator.data.get("mregstatus")
        if val is None:
            return None
        try:
            return int(val) != 0
        except (TypeError, ValueError):
            return None


# A household uses water at least once a day, so unchanged data means
# either nobody is home or the cloud stopped delivering (device error,
# rate limiting)
NO_CHANGE_AFTER = timedelta(hours=24)
# Only judge while polls succeed, otherwise the cloud is simply unreachable
POLL_MAX_AGE = timedelta(hours=1)


class GruenbeckNoDataChangeBinarySensor(GruenbeckBinarySensor):
    """On if polls succeed but the device data has not changed for a day."""

    KEY = "no_data_change"
    # No problem class: it can also just mean that nobody is home
    _attr_entity_category = EntityCategory.DIAGNOSTIC

    @property
    def is_on(self) -> bool | None:
        """Return true if no device value changed recently."""
        last_change = self.coordinator.last_data_change
        last_poll = self.coordinator.last_poll
        if last_change is None or last_poll is None:
            return None
        now = dt_util.utcnow()
        return now - last_poll < POLL_MAX_AGE and now - last_change > NO_CHANGE_AFTER

    @property
    def extra_state_attributes(self) -> dict[str, Any] | None:
        """Return the description and the time of the last data change."""
        attributes = super().extra_state_attributes
        return {**attributes, "since": self.coordinator.last_data_change}
