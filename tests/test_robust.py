"""Outages, personal data and the settings dialog."""

from datetime import timedelta
from unittest.mock import AsyncMock, MagicMock, patch

from homeassistant.config_entries import ConfigEntryState
from homeassistant.util import dt as dt_util
from pygruenbeck_cloud.exceptions import PyGruenbeckCloudResponseStatusError
from pytest_homeassistant_custom_component.common import (
    MockConfigEntry,
    async_fire_time_changed,
)

from .conftest import DEVICE_ID, DOMAIN


def reauth(hass):
    """Return the open questions for a new password."""
    return [
        flow
        for flow in hass.config_entries.flow.async_progress()
        if flow["context"]["source"] == "reauth"
    ]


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
    assert not reauth(hass)
    api.close.assert_awaited_once()


async def test_password_changed_while_running(hass, setup_integration, freezer):
    """A login that is not renewed is made again; if rejected, ask."""
    entry = await setup_integration()
    coordinator = hass.data[DOMAIN][entry.entry_id]
    api = coordinator.cloud._api
    refused = PyGruenbeckCloudResponseStatusError("400")

    # The password is still right: the poll goes on
    api.login.reset_mock()
    api._get_web_access_token = AsyncMock(side_effect=[refused, *["token"] * 50])
    await coordinator.async_refresh()
    assert coordinator.last_update_success
    api.login.assert_awaited_once()

    # An outage is not a wrong password
    api._get_web_access_token = AsyncMock(side_effect=refused)
    api.login = AsyncMock(side_effect=refused)
    await coordinator.async_refresh()
    assert not coordinator.last_update_success and not reauth(hass)

    api.login = AsyncMock(return_value=False)
    await coordinator.async_refresh()
    await hass.async_block_till_done()
    assert len(reauth(hass)) == 1
    # No further attempts with the rejected password
    for _ in range(3):
        freezer.tick(timedelta(hours=1))
        async_fire_time_changed(hass)
        await hass.async_block_till_done()
    api.login.assert_awaited_once()


async def test_personal_data_is_not_kept(
    hass, hass_storage, setup_integration, cloud_data
):
    """Of name, phone and e-mail only the change is stored and shown."""
    key = f"{DOMAIN}_{DEVICE_ID}_setting_changes"
    time = "2026-12-01T10:00:00+01:00"
    other = {"time": time, "source": "parameters", "key": "pled", "old": 0, "new": 1}
    hass_storage[key] = {
        "version": 1, "key": key,
        "data": {"changes": [{**other, "key": "ptelnr", "old": "0123", "new": "0456"}, other]},
    }
    cloud_data["parameters"]["pmailadress"] = "a@old.example"
    await setup_integration()
    stored = hass_storage[key]["data"]["changes"]
    assert stored == [{"time": time, "source": "parameters", "key": "ptelnr"}, other]

    cloud_data["parameters"]["pmailadress"] = "a@new.example"
    await hass.services.async_call(
        "button", "press", {"entity_id": "button.se21_plant_fetch_settings_now"}, blocking=True
    )
    await hass.async_block_till_done()
    changes = hass.states.get("sensor.se21_plant_changed_settings").attributes["changes"]
    assert changes[0].endswith(" pmailadress: changed")
    assert changes[1:] == ["2026-12-01 10:00 ptelnr: changed", "2026-12-01 10:00 pled: 0 → 1"]
    async_fire_time_changed(hass, dt_util.utcnow() + timedelta(seconds=10))
    await hass.async_block_till_done()
    assert "example" not in str(hass_storage[key])


async def test_rejected_password_is_asked_for(hass):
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
    assert entry.state is ConfigEntryState.SETUP_ERROR
    assert "password" in entry.reason
    assert [f["step_id"] for f in reauth(hass)] == ["reauth_confirm"]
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
    coordinator._record_setting_changes(
        "_parameters", {"ptelnr": "0123", "pled": 0}, {"ptelnr": "0456", "pled": 1}
    )
    before = len(cloud.calls)
    result = await async_get_config_entry_diagnostics(hass, entry)
    text = str(result)
    assert not any(word in text for word in ("0123", "0456", DEVICE_ID, "'pass'"))
    pled, ptelnr = sorted(result["setting_changes"], key=lambda c: c["key"])
    assert (pled["old"], pled["new"]) == (0, 1)
    assert ptelnr["key"] == "ptelnr"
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
