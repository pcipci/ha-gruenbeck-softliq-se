"""The Grünbeck softliQ SE integration."""
from __future__ import annotations

from homeassistant.config_entries import ConfigEntry
from homeassistant.const import CONF_PASSWORD, CONF_USERNAME, Platform
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import ConfigEntryNotReady
from homeassistant.helpers import config_validation as cv, device_registry as dr, entity_registry as er
from homeassistant.helpers.typing import ConfigType
from pygruenbeck_cloud import PyGruenbeckCloud

from .blueprint import async_install_blueprint
from .card import async_register_card
from .const import CONF_DEVICE_ID, DOMAIN, LOGGER, CONF_SCAN_INTERVAL, DEFAULT_SCAN_INTERVAL
from .coordinator import GruenbeckDataUpdateCoordinator
from .entity import ENTITY_GROUPS
from .models import device_name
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

PLATFORMS: list[Platform] = [
    Platform.SENSOR,
    Platform.BINARY_SENSOR,
    Platform.NUMBER,
    Platform.SWITCH,
    Platform.DATE,
    Platform.BUTTON,
]

CONFIG_SCHEMA = cv.config_entry_only_config_schema(DOMAIN)


async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Set up the integration: serve the dashboard card."""
    await async_register_card(hass)
    await async_install_blueprint(hass)
    async_register_services(hass)
    return True


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Set up Grünbeck Cloud SE from a config entry."""
    username = entry.data[CONF_USERNAME]
    password = entry.data[CONF_PASSWORD]
    device_id = entry.data[CONF_DEVICE_ID]

    # Create PyGruenbeckCloud API instance
    api = PyGruenbeckCloud(username, password)

    # Perform initial login to authenticate and verify session is working
    try:
        await api.login()
    except Exception as err:  # noqa: BLE001 - the library raises many kinds
        if api.session:
            await api.close()
        # Home Assistant tries again by itself, e.g. after an internet outage
        raise ConfigEntryNotReady(f"Login to the Grünbeck cloud failed: {err}") from err

    # Get scan interval from options, falling back to default
    scan_interval = entry.options.get(CONF_SCAN_INTERVAL, DEFAULT_SCAN_INTERVAL)

    # Create DataUpdateCoordinator
    coordinator = GruenbeckDataUpdateCoordinator(
        hass, api, device_id, scan_interval
    )

    await coordinator.async_load_service_dates()
    await coordinator.async_load_salt_refills()
    await coordinator.async_load_water_meter()
    await coordinator.async_load_setting_changes()

    # Fetch initial data before completing setup
    await coordinator.async_config_entry_first_refresh()

    hass.data.setdefault(DOMAIN, {})[entry.entry_id] = coordinator

    _async_remove_obsolete_entities(hass, entry, device_id)

    # Register the main device first, the group devices refer to it
    info = (coordinator.data or {}).get("_info") or {}
    device_registry = dr.async_get(hass)
    main_device = device_registry.async_get_or_create(
        config_entry_id=entry.entry_id,
        identifiers={(DOMAIN, device_id)},
        name=device_name(coordinator.features, "plant", hass.config.language),
        manufacturer="Grünbeck",
        model=coordinator.features.model,
        sw_version=info.get("swVersion"),
        hw_version=info.get("hwVersionCl"),
    )
    # Link the group devices to the main device. Done here with the device
    # id instead of via_device in DeviceInfo, which newer Home Assistant
    # versions deprecate.
    for group in ENTITY_GROUPS:
        group_device = device_registry.async_get_or_create(
            config_entry_id=entry.entry_id,
            identifiers={(DOMAIN, f"{device_id}_{group}")},
            name=device_name(coordinator.features, group, hass.config.language),
            manufacturer="Grünbeck",
        )
        if group_device.via_device_id != main_device.id:
            device_registry.async_update_device(
                group_device.id, via_device_id=main_device.id
            )

    # Set up all platforms
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)

    # Go on with the curves of a former integration, if that was wanted
    await async_start_take_over(hass, entry, device_id, info.get("serialNumber"))

    # Register update listener to update options
    entry.async_on_unload(entry.add_update_listener(update_listener))

    return True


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


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Unload a config entry."""
    if unload_ok := await hass.config_entries.async_unload_platforms(
        entry, PLATFORMS
    ):
        coordinator: GruenbeckDataUpdateCoordinator = hass.data[DOMAIN].pop(
            entry.entry_id
        )
        await coordinator.async_shutdown_live_mode()
        if coordinator.api.session:
            await coordinator.api.close()

    return unload_ok


async def update_listener(hass: HomeAssistant, entry: ConfigEntry) -> None:
    """Handle options update."""
    await hass.config_entries.async_reload(entry.entry_id)

