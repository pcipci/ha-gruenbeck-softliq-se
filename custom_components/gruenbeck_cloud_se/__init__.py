"""Grünbeck softliQ SE: water softeners in the Grünbeck cloud."""

from __future__ import annotations

from homeassistant.config_entries import ConfigEntry
from homeassistant.const import CONF_PASSWORD, CONF_USERNAME, Platform
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import ConfigEntryAuthFailed, ConfigEntryNotReady
from homeassistant.helpers import (
    config_validation as cv,
    device_registry as dr,
    entity_registry as er,
)
from homeassistant.helpers.typing import ConfigType
from pygruenbeck_cloud import PyGruenbeckCloud

from .blueprint import async_install_blueprint
from .card import async_register_card
from .cloud import LoginRejected
from .const import (
    CONF_DEVICE_ID,
    CONF_SCAN_INTERVAL,
    DEFAULT_SCAN_INTERVAL,
    DOMAIN,
    LOGGER,
)
from .coordinator import GruenbeckDataUpdateCoordinator
from .entity import ENTITY_GROUPS, group_device_info, main_device_info
from .old_statistics import async_start as async_start_take_over
from .services import async_register_services

# Exchanger 2 entities of earlier versions, removed on single exchanger
# devices (softliQ SE) only
SECOND_EXCHANGER_ENTITIES = {
    ("sensor", "mRescapa2"),
    ("sensor", "mresidcap2"),
    ("sensor", "mflow2"),
    ("sensor", "mflowblend"),
}

# Entities of earlier versions that no longer exist: (platform, key)
OBSOLETE_ENTITIES = {
    # Sum of the daily values: not a daily value, duplicates salt_total
    ("sensor", "salt_daily_sum"),
    ("sensor", "mregpercent2"),
    ("sensor", "mreswatadmod"),
    ("sensor", "mlime"),
    ("sensor", "water_today"),
    ("sensor", "salt_today"),
    ("sensor", "operation_mode"),
    ("button", "regenerate"),  # unsupported on the SE series
    ("sensor", "next_regeneration"),
    # Eco/Comfort/Power do not exist on the SE series, replaced by iQ-Mode
    ("select", "operation_mode"),
    # LED ring raw value sensor (local10) and select (local11), now switches
    ("sensor", "led_ring_mode"),
    ("select", "led_ring_mode"),
}

PLATFORMS = [
    Platform.BINARY_SENSOR,
    Platform.BUTTON,
    Platform.DATE,
    Platform.NUMBER,
    Platform.SENSOR,
    Platform.SWITCH,
]

CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Provide what does not depend on a softener: card, blueprint, actions."""
    await async_register_card(hass)
    await async_install_blueprint(hass)
    async_register_services(hass)
    return True


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Log in, read the softener once and create its devices and entities."""
    device_id = entry.data[CONF_DEVICE_ID]
    api = PyGruenbeckCloud(entry.data[CONF_USERNAME], entry.data[CONF_PASSWORD])
    coordinator = GruenbeckDataUpdateCoordinator(
        hass,
        api,
        device_id,
        entry.options.get(CONF_SCAN_INTERVAL, DEFAULT_SCAN_INTERVAL),
    )
    try:
        await coordinator.cloud.async_login()
        await coordinator.async_load_stored()
        await coordinator.async_config_entry_first_refresh()
    except (ConfigEntryAuthFailed, ConfigEntryNotReady):
        await coordinator.async_close()
        raise
    except LoginRejected as err:
        await coordinator.async_close()
        # Home Assistant stops trying and asks for the new password
        raise ConfigEntryAuthFailed(str(err)) from err
    except Exception as err:  # noqa: BLE001 - the library raises many kinds
        await coordinator.async_close()
        # Home Assistant tries again by itself, e.g. after an internet outage
        raise ConfigEntryNotReady(f"Grünbeck cloud not available: {err}") from err

    hass.data.setdefault(DOMAIN, {})[entry.entry_id] = coordinator
    entry.async_on_unload(entry.add_update_listener(_async_options_changed))

    _async_remove_obsolete_entities(hass, entry, device_id)
    _async_create_devices(hass, entry, coordinator)
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)

    # Go on with the curves of a former integration, if that was wanted
    serial = (coordinator.data.get("_info") or {}).get("serialNumber")
    await async_start_take_over(hass, entry, device_id, serial)
    return True


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Remove the entities and end the connection."""
    if not await hass.config_entries.async_unload_platforms(entry, PLATFORMS):
        return False
    await hass.data[DOMAIN].pop(entry.entry_id).async_close()
    return True


async def _async_options_changed(hass: HomeAssistant, entry: ConfigEntry) -> None:
    """Start again with the new interval or password."""
    await hass.config_entries.async_reload(entry.entry_id)


def _async_create_devices(
    hass: HomeAssistant, entry: ConfigEntry, coordinator: GruenbeckDataUpdateCoordinator
) -> None:
    """Create the device pages, the groups connected via the softener.

    The connection is made with the id of the device here: via_device in
    DeviceInfo is deprecated in newer versions of Home Assistant.
    """
    registry = dr.async_get(hass)

    def create(info: dr.DeviceInfo) -> dr.DeviceEntry:
        return registry.async_get_or_create(config_entry_id=entry.entry_id, **info)

    softener = create(main_device_info(coordinator))
    for group in ENTITY_GROUPS:
        device = create(group_device_info(coordinator, group))
        if device.via_device_id != softener.id:
            registry.async_update_device(device.id, via_device_id=softener.id)


def _async_remove_obsolete_entities(
    hass: HomeAssistant, entry: ConfigEntry, device_id: str
) -> None:
    """Remove entities that were dropped in newer versions."""
    registry = er.async_get(hass)
    removed = set(OBSOLETE_ENTITIES)
    if not hass.data[DOMAIN][entry.entry_id].features.second_exchanger:
        removed |= SECOND_EXCHANGER_ENTITIES
    obsolete = {(platform, f"{device_id}_{key}") for platform, key in removed}
    for entity in er.async_entries_for_config_entry(registry, entry.entry_id):
        if (entity.domain, entity.unique_id) in obsolete:
            LOGGER.info("Removing obsolete entity %s", entity.entity_id)
            registry.async_remove(entity.entity_id)
