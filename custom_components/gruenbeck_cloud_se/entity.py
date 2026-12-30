"""What all entities have in common: id, name, device and description."""

from __future__ import annotations

from typing import Any

from homeassistant.helpers.device_registry import DeviceInfo
from homeassistant.helpers.update_coordinator import CoordinatorEntity

from .const import DOMAIN
from .coordinator import GruenbeckDataUpdateCoordinator
from .descriptions import get_description
from .models import device_name

# Entities are grouped into sub-devices, everything else stays on the main
# device ("operation").
ENTITY_GROUPS = {
    "consumption": {
        "calculated_water_consumption",
        "water_meter",
        "water_meter_adjust",
        "water_total",
        "salt_total",
        "lime_total",
        "average_flow_rate",
        "msaltusage",
        "mcountwater1",
        "mcountwater2",
        "mcountwatertank",
    },
    "daily": {
        "water_yesterday",
        "lime_retained_yesterday",
        "salt_yesterday",
    },
    "maintenance": {
        "last_maintenance",
        "last_inspection",
        "maintenance_done",
        "inspection_done",
        "next_maintenance",
        "next_inspection",
        "maintenance_days_remaining",
        "inspection_days_remaining",
        "maintenance_interval",
    },
    "settings": {
        "raw_water_hardness",
        "soft_water_hardness",
        "regeneration_time",
        "nominal_flow",
        "iq_mode",
        "led_brightness",
        "led_ring_permanent",
        "led_ring_failure",
        "led_ring_message",
        "led_ring_flow",
        "buzzer",
        "track_regeneration",
        "mcapacity",
    },
}


def main_device_info(coordinator: GruenbeckDataUpdateCoordinator) -> DeviceInfo:
    """Return the device page of the softener itself."""
    info = (coordinator.data or {}).get("_info") or {}
    return DeviceInfo(
        **group_device_info(coordinator, None),
        model=coordinator.features.model,
        sw_version=info.get("swVersion"),
        hw_version=info.get("hwVersionCl"),
    )


def group_device_info(
    coordinator: GruenbeckDataUpdateCoordinator, group: str | None
) -> DeviceInfo:
    """Return the device page of a group of entities, None: the softener."""
    language = coordinator.hass.config.language
    ending = f"_{group}" if group else ""
    return DeviceInfo(
        identifiers={(DOMAIN, f"{coordinator.device_id}{ending}")},
        name=device_name(coordinator.features, group or "plant", language),
        manufacturer="Grünbeck",
    )


def _group_of(key: str) -> str | None:
    """Return the group an entity belongs to."""
    return next((name for name, keys in ENTITY_GROUPS.items() if key in keys), None)


class GruenbeckEntity(CoordinatorEntity[GruenbeckDataUpdateCoordinator]):
    """An entity of the softener.

    The key is part of the unique id and must never change. In lower case it is
    also the key of the name in translations/ and the text in descriptions.py.
    """

    _attr_has_entity_name = True
    # The same text all the time, not for the history
    _unrecorded_attributes = frozenset({"description"})

    def __init__(self, coordinator: GruenbeckDataUpdateCoordinator, key: str) -> None:
        """Give the entity its id, name and device."""
        super().__init__(coordinator)
        self.entity_key = key
        self._attr_translation_key = key.lower()
        self._attr_unique_id = f"{coordinator.device_id}_{key}"
        group = _group_of(key)
        self._attr_device_info = (
            group_device_info(coordinator, group)
            if group
            else main_device_info(coordinator)
        )

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        """Return what the entity shows, in the language of Home Assistant."""
        text = get_description(self.entity_key, self.hass.config.language)
        return {} if text is None else {"description": text}
