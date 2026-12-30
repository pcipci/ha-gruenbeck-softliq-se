"""Outages, personal data and the settings dialog."""

from datetime import timedelta
from unittest.mock import AsyncMock, MagicMock, patch

from homeassistant.config_entries import ConfigEntryState
from pytest_homeassistant_custom_component.common import MockConfigEntry

from .conftest import DEVICE_ID, DOMAIN


async def test_login_failure_is_tried_again(hass):
    api = MagicMock()
    api.login = AsyncMock(side_effect=RuntimeError("no internet"))
    api.close = AsyncMock()
    entry = MockConfigEntry(
        domain=DOMAIN,
        data={"username": "user", "password": "pass", "device_id": DEVICE_ID},
    )
    entry.add_to_hass(hass)
    with patch(f"custom_components.{DOMAIN}.PyGruenbeckCloud", return_value=api):
        await hass.config_entries.async_setup(entry.entry_id)
        await hass.async_block_till_done()
    assert entry.state is ConfigEntryState.SETUP_RETRY
    api.close.assert_awaited_once()


async def test_rejected_password_is_named(hass):
    api = MagicMock()
    api.login = AsyncMock(return_value=False)
    api.close = AsyncMock()
    entry = MockConfigEntry(
        domain=DOMAIN,
        data={"username": "user", "password": "pass", "device_id": DEVICE_ID},
    )
    entry.add_to_hass(hass)
    with patch(f"custom_components.{DOMAIN}.PyGruenbeckCloud", return_value=api):
        await hass.config_entries.async_setup(entry.entry_id)
        await hass.async_block_till_done()
    assert entry.state is ConfigEntryState.SETUP_RETRY
    assert "password" in entry.reason
    api.close.assert_awaited_once()


async def test_average_flow_only_counts_polls(
    hass, setup_integration, cloud, cloud_data, freezer
):
    """A changed setting or an outage in between does not shorten the time."""
    entry = await setup_integration()
    coordinator = hass.data[DOMAIN][entry.entry_id]
    entity_id = "sensor.se21_consumption_average_flow_rate_last_interval"
    freezer.tick(timedelta(minutes=5))
    await coordinator.async_set_parameter("pbuzzer", True)
    assert hass.states.get(entity_id).state == "unknown"
    good, cloud.request = cloud.request, MagicMock(side_effect=OSError)
    await coordinator.async_refresh()
    cloud.request = good
    freezer.tick(timedelta(minutes=5))
    cloud_data["update"]["mrescapa1"] -= 50
    await coordinator.async_refresh()
    await hass.async_block_till_done()
    assert float(hass.states.get(entity_id).state) == 5.0


async def test_diagnostics_without_personal_data(hass, setup_integration, cloud):
    from custom_components.gruenbeck_cloud_se.diagnostics import (
        async_get_config_entry_diagnostics,
    )

    entry = await setup_integration()
    coordinator = hass.data[DOMAIN][entry.entry_id]
    coordinator.setting_changes = [
        {"key": "ptelnr", "old": "0123", "new": "0456"},
        {"key": "pled", "old": 0, "new": 1},
    ]
    before = len(cloud.calls)
    result = await async_get_config_entry_diagnostics(hass, entry)
    text = str(result)
    assert not any(word in text for word in ("0123", "0456", DEVICE_ID, "'pass'"))
    assert result["setting_changes"][1] == {"key": "pled", "old": 0, "new": 1}
    # The download asks the cloud for nothing
    assert len(cloud.calls) == before


async def test_settings_do_not_show_the_password(hass, setup_integration):
    entry = await setup_integration()
    result = await hass.config_entries.options.async_init(entry.entry_id)
    field = next(k for k in result["data_schema"].schema if k == "password")
    assert "pass" not in str(getattr(field, "default", ""))
    with patch(f"custom_components.{DOMAIN}.async_setup_entry", return_value=True):
        result = await hass.config_entries.options.async_configure(
            result["flow_id"], {"scan_interval": 15}
        )
        await hass.async_block_till_done()
    assert result["type"] == "create_entry"
    assert entry.data["password"] == "pass"
    assert entry.options["scan_interval"] == 15


async def test_refill_is_recorded_once(hass, hass_storage, setup_integration, cloud_data):
    """Recording updates the entities, which must not record it again."""
    key = f"{DOMAIN}_{DEVICE_ID}_salt_refills"
    twice = {"time": "2026-11-01T10:00+01:00", "detected": True}
    hass_storage[key] = {
        "version": 1, "key": key,
        "data": {"log": [twice, dict(twice), {**twice, "kg": 25}, dict(twice)]},
    }
    cloud_data["update"]["msaltrange"] = False
    entry = await setup_integration()
    coordinator = hass.data[DOMAIN][entry.entry_id]
    # What earlier versions stored several times is cleaned up
    assert coordinator.salt_refill_log == [{**twice, "kg": 25}]
    cloud_data["update"]["msaltrange"] = True
    await coordinator.async_refresh()
    await hass.async_block_till_done()
    assert len(coordinator.salt_refill_log) == 2
