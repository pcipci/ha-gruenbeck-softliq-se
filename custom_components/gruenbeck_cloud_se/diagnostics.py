"""Diagnostics support for Grünbeck softliQ SE."""
from __future__ import annotations

from typing import Any

from homeassistant.components.diagnostics import REDACTED, async_redact_data
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import CONF_PASSWORD, CONF_USERNAME
from homeassistant.core import HomeAssistant
from homeassistant.helpers import entity_registry as er

from .const import CONF_DEVICE_ID, DOMAIN
from .coordinator import GruenbeckDataUpdateCoordinator

TO_REDACT = {
    CONF_USERNAME,
    CONF_PASSWORD,
    CONF_DEVICE_ID,
    "id",
    "serialNumber",
    "sncu",
    "name",
    "pname",
    "ptelnr",
    "pmailadress",
}


def _setting_changes(changes: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Return the changed settings without personal values (phone, e-mail)."""
    return [
        {**change, "old": REDACTED, "new": REDACTED}
        if change.get("key") in TO_REDACT
        else change
        for change in changes
    ]


def _entities(hass: HomeAssistant, entry: ConfigEntry) -> list[dict[str, Any]]:
    """Return the registered entities with their current state."""
    result = []
    for entity in er.async_entries_for_config_entry(er.async_get(hass), entry.entry_id):
        state = hass.states.get(entity.entity_id)
        result.append(
            {
                "entity_id": entity.entity_id,
                "key": (entity.unique_id or "").removeprefix(
                    f"{entry.data[CONF_DEVICE_ID]}_"
                ),
                "translation_key": entity.translation_key,
                "disabled_by": entity.disabled_by,
                "state": state.state if state else None,
            }
        )
    return result


async def async_get_config_entry_diagnostics(
    hass: HomeAssistant, entry: ConfigEntry
) -> dict[str, Any]:
    """Return diagnostics with the raw cloud responses."""
    coordinator: GruenbeckDataUpdateCoordinator = hass.data[DOMAIN][entry.entry_id]
    return {
        "entry": async_redact_data(dict(entry.data), TO_REDACT),
        "data": async_redact_data(coordinator.data or {}, TO_REDACT),
        "setting_changes": _setting_changes(coordinator.setting_changes),
        "entities": _entities(hass, entry),
    }
