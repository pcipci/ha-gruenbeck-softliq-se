"""Curves of a former Grünbeck integration (docs/OLD_STATISTICS.md)."""
from __future__ import annotations

from datetime import timedelta
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from homeassistant.components.recorder import get_instance
from homeassistant.components.recorder.statistics import (
    StatisticMeanType,
    async_import_statistics,
    get_metadata,
    statistics_during_period,
)
from homeassistant.helpers import entity_registry as er
from homeassistant.util import dt as dt_util
from pytest_homeassistant_custom_component.common import async_fire_time_changed
from pytest_homeassistant_custom_component.components.recorder.common import (
    async_wait_recording_done,
    do_adhoc_statistics,
)

from custom_components.gruenbeck_cloud_se.old_statistics import (
    _as_total,
    async_find_left,
    async_find_old,
    async_request,
    async_take_over,
)

from .conftest import DEVICE_ID, DOMAIN, FIXTURE, FakeCloud

SERIAL = "000000"
NOW = dt_util.utcnow().replace(minute=0, second=0, microsecond=0)
OTHER = "sensor.softliq_se_test_"  # default ids of hagruenbeck_cloud
FIRST = "sensor.grunbeck_softliq_se_"  # default ids of 0.1.x
COUNT = "sensor.se21_plant_regeneration_count"
WATER = "sensor.se21_consumption_water_volume_0_degdh"
SALT = "sensor.se21_consumption_salt_counter_of_the_unit_whole_kg"
PERCENT = "sensor.se21_plant_remaining_capacity_percent"
CLASSES = {"L": "volume", "m³": "volume", "kg": "mass", "g": "mass"}


@pytest.fixture(autouse=True)
def auto_enable_custom_integrations(recorder_mock, enable_custom_integrations, freezer):
    """Record statistics, away from the full hour that summarizes them."""
    freezer.move_to(NOW + timedelta(minutes=20))


async def curve(hass, statistic_id, values, unit=None, total=False, days_ago=3):
    """Import an hourly curve that ended some days ago."""
    begin = NOW - timedelta(days=days_ago, hours=len(values) - 1)
    rows = []
    for i, value in enumerate(values):
        data = (
            {"state": value, "sum": value - values[0]}
            if total
            else {"mean": value, "min": value, "max": value}
        )
        rows.append({"start": begin + timedelta(hours=i), **data})
    async_import_statistics(
        hass,
        {
            "has_sum": total,
            "mean_type": StatisticMeanType.NONE
            if total
            else StatisticMeanType.ARITHMETIC,
            "name": None,
            "source": "recorder",
            "statistic_id": statistic_id,
            "unit_class": CLASSES.get(unit),
            "unit_of_measurement": unit,
        },
        rows,
    )
    await async_wait_recording_done(hass)


async def read(hass, statistic_id, field, period="hour"):
    """Return the values of a curve."""
    await async_wait_recording_done(hass)
    rows = await get_instance(hass).async_add_executor_job(
        statistics_during_period,
        hass,
        NOW - timedelta(days=900),
        None,
        {statistic_id},
        period,
        None,
        {field},
    )
    return [round(r[field], 3) for r in rows.get(statistic_id, [])]


async def compile_now(hass, minutes=0):
    """Let Home Assistant compile the statistics of five minutes."""
    await async_wait_recording_done(hass)
    do_adhoc_statistics(hass, start=start_5min() + timedelta(minutes=minutes))
    await async_wait_recording_done(hass)


def start_5min():
    now = dt_util.utcnow()
    return now.replace(minute=now.minute - now.minute % 5, second=0, microsecond=0)


async def take(hass):
    """Take over and return the ids of the curves that go on."""
    result = await async_take_over(hass, DEVICE_ID, SERIAL)
    return {t.old.statistic_id: t.entity_id for t in result if t.done}


async def test_total_goes_on_from_the_old_one(hass, setup_integration):
    """The sum has no jump, and the consumption in between is not lost."""
    await setup_integration()
    await compile_now(hass)
    # Counter in the fixture: 12. The old curve ended at 10.
    await curve(hass, f"{FIRST}regeneration_count", [7, 8, 10], total=True)
    assert await take(hass) == {f"{FIRST}regeneration_count": COUNT}

    assert await read(hass, COUNT, "sum") == [0, 1, 3]
    assert await read(hass, COUNT, "state") == [7, 8, 10]
    # 3 from the old curve and 2 while no integration was there
    assert await read(hass, COUNT, "sum", "5minute") == [5]
    # The old curve is untouched
    assert await read(hass, f"{FIRST}regeneration_count", "sum") == [0, 1, 3]


async def test_new_values_count_on(hass, setup_integration, cloud_data):
    """Statistics compiled later go on from the shifted sum."""
    entry = await setup_integration()
    await compile_now(hass)
    await curve(hass, f"{FIRST}regeneration_count", [7, 8, 10], total=True)
    await take(hass)
    cloud_data["update"]["mcountreg"] = 15
    coordinator = hass.data[DOMAIN][entry.entry_id]
    coordinator.async_set_updated_data({**coordinator.data, "mcountreg": 15})
    await hass.async_block_till_done()
    await compile_now(hass, 5)
    assert await read(hass, COUNT, "sum", "5minute") == [5, 8]


async def test_second_run_changes_nothing(hass, setup_integration):
    await setup_integration()
    await compile_now(hass)
    await curve(hass, f"{FIRST}regeneration_count", [7, 8, 10], total=True)
    assert await async_find_left(hass, DEVICE_ID, SERIAL)
    await take(hass)
    before = await read(hass, COUNT, "sum"), await read(hass, COUNT, "sum", "5minute")
    assert await async_find_left(hass, DEVICE_ID, SERIAL) == []
    assert await take(hass) == {}
    after = await read(hass, COUNT, "sum"), await read(hass, COUNT, "sum", "5minute")
    assert after == before


async def test_several_old_curves_are_chained(hass, setup_integration):
    """The older of two curves goes in front of the newer one."""
    await setup_integration()
    await compile_now(hass)
    await curve(hass, f"{FIRST}regeneration_count", [1, 4], total=True, days_ago=30)
    await curve(
        hass, "sensor.se24_anlage_anzahl_regenerationen", [6, 9], total=True
    )
    assert len(await take(hass)) == 2
    assert await read(hass, COUNT, "state") == [1, 4, 6, 9]
    # 1→4, two in between, 6→9, three until today's 12
    assert await read(hass, COUNT, "sum") == [0, 3, 5, 8]
    assert await read(hass, COUNT, "sum", "5minute") == [11]


async def test_counter_starting_over(hass, setup_integration):
    """A counter smaller than the old one adds nothing for the gap."""
    await setup_integration()
    await compile_now(hass)
    await curve(hass, f"{FIRST}regeneration_count", [100, 120], total=True)
    await take(hass)
    assert await read(hass, COUNT, "sum", "5minute") == [20]


async def test_measurement(hass, setup_integration):
    await setup_integration()
    await compile_now(hass)
    await curve(
        hass, f"{FIRST}exchanger_1_remaining_capacity_percent", [60, 55, 50], "%"
    )
    assert list((await take(hass)).values()) == [PERCENT]
    assert await read(hass, PERCENT, "mean") == [60, 55, 50]


async def test_flow_had_another_unit(hass, setup_integration):
    """0.1.x showed litres per minute as m³/h: the number stays."""
    await setup_integration()
    await compile_now(hass)
    await curve(hass, f"{FIRST}exchanger_1_flow_rate", [9.5], "m³/h")
    await take(hass)
    assert await read(hass, "sensor.se21_plant_flow_rate", "mean") == [9.5]


async def test_hagruenbeck_cloud(hass, setup_integration):
    """Water with another unit, salt recorded as a measurement."""
    await setup_integration()
    await compile_now(hass)
    await curve(hass, f"{OTHER}weichwasserverbrauch", [1, 2], "L", total=True)
    await curve(hass, f"{OTHER}salt_consumption", [3, 5, 5, 8], "kg")
    assert await take(hass) == {
        f"{OTHER}weichwasserverbrauch": WATER,
        f"{OTHER}salt_consumption": SALT,
    }
    assert await read(hass, WATER, "state") == [1, 2]
    assert await read(hass, WATER, "sum", "5minute") == [2]
    assert await read(hass, SALT, "sum") == [0, 2, 2, 5]


async def test_deleted_entities_are_known_by_the_registry(hass, setup_integration):
    """An id chosen by the user is found, that of another softener is not."""
    registry = er.async_get(hass)
    for serial, name in ((SERIAL, "keller_wasser"), ("999", "gartenhaus_wasser")):
        entity = registry.async_get_or_create(
            "sensor",
            "gruenbeck_cloud",
            f"{serial}_soft_water_quantity",
            suggested_object_id=name,
        )
        registry.async_remove(entity.entity_id)
        await curve(hass, f"sensor.{name}", [1, 2], "L", total=True)
    old = await async_find_old(hass, DEVICE_ID, SERIAL)
    assert [(c.key, c.statistic_id) for c in old] == [
        ("mcountwater1", "sensor.keller_wasser")
    ]


async def test_foreign_curves_are_left_alone(hass, setup_integration):
    await setup_integration()
    await curve(hass, "sensor.heizung_flow_rate", [1], "L/min")
    await curve(hass, "sensor.geschirrspuler_salzverbrauch", [1], "kg")
    await curve(hass, "sensor.softliq_se_other_salt_consumption", [1], "kg")
    await curve(hass, f"{FIRST}regeneration_status", [0])
    await curve(hass, f"{FIRST}salt_usage", [1, 2], "L", total=True)
    hass.states.async_set(f"{FIRST}regeneration_count", "1")
    await curve(hass, f"{FIRST}regeneration_count", [1, 2], total=True)
    assert await async_find_old(hass, DEVICE_ID, SERIAL) == []


async def test_deleted_and_added_again(hass, setup_integration):
    """The same entities come back under their ids, nothing is left behind."""
    entry = await setup_integration()
    await curve(hass, COUNT, [7, 8], total=True)
    await hass.config_entries.async_remove(entry.entry_id)
    await hass.async_block_till_done()
    assert await async_find_old(hass, DEVICE_ID, SERIAL) == []
    await setup_integration("de")
    assert hass.states.get(COUNT).state == "12"


async def test_added_again_after_a_takeover(hass, setup_integration):
    """What the remembered entities already have is not offered again."""
    entry = await setup_integration()
    await compile_now(hass)
    await curve(hass, f"{FIRST}regeneration_count", [7, 8, 10], total=True)
    assert len(await async_find_left(hass, DEVICE_ID, SERIAL, setup=True)) == 1
    await take(hass)
    await hass.config_entries.async_remove(entry.entry_id)
    await hass.async_block_till_done()
    assert await async_find_old(hass, DEVICE_ID, SERIAL)
    assert await async_find_left(hass, DEVICE_ID, SERIAL, setup=True) == []


async def test_automatic_after_setup(hass, setup_integration, freezer):
    """Wanted during setup: carried out as soon as there are statistics."""
    await curve(hass, f"{FIRST}regeneration_count", [7, 8, 10], total=True)
    await async_request(hass, DEVICE_ID, True)
    await setup_integration()

    async def later():
        freezer.tick(130)
        async_fire_time_changed(hass)
        await hass.async_block_till_done(wait_background_tasks=True)
        await async_wait_recording_done(hass)

    await later()
    assert await read(hass, COUNT, "sum") == []
    await compile_now(hass)
    with patch(
        "custom_components.gruenbeck_cloud_se.old_statistics"
        ".persistent_notification.async_create"
    ) as notify:
        await later()
        await later()
    assert await read(hass, COUNT, "sum") == [0, 1, 3]
    notify.assert_called_once()
    assert "Regeneration count" in notify.call_args.args[1]


async def test_not_wanted(hass, setup_integration, freezer):
    await curve(hass, f"{FIRST}regeneration_count", [7, 8, 10], total=True)
    await async_request(hass, DEVICE_ID, False)
    await setup_integration()
    await compile_now(hass)
    freezer.tick(130)
    async_fire_time_changed(hass)
    await hass.async_block_till_done(wait_background_tasks=True)
    assert await read(hass, COUNT, "sum") == []


async def test_offer_during_setup(hass):
    """The dialog lists the old curves, the box is ticked."""
    await curve(hass, f"{OTHER}salzverbrauch", [3, 5], "kg")
    device = SimpleNamespace(
        id=DEVICE_ID, name="Keller", series="softliQ.SE", serial_number=SERIAL
    )
    api = MagicMock()
    api.login = AsyncMock(return_value=True)
    api.close = AsyncMock()
    api.get_devices = AsyncMock(return_value=[device])
    api._get_web_access_token = AsyncMock(return_value="token")
    api.session = FakeCloud(FIXTURE)
    base = f"custom_components.{DOMAIN}"
    with (
        patch(f"{base}.PyGruenbeckCloud", return_value=api),
        patch(f"{base}.config_flow.PyGruenbeckCloud", return_value=api),
    ):
        flow = hass.config_entries.flow
        result = await flow.async_init(DOMAIN, context={"source": "user"})
        result = await flow.async_configure(
            result["flow_id"], {"username": "u", "password": "p"}
        )
        result = await flow.async_configure(
            result["flow_id"], {"device_id": DEVICE_ID}
        )
        assert result["step_id"] == "old_statistics"
        assert f"{OTHER}salzverbrauch" in result["description_placeholders"]["curves"]
        result = await flow.async_configure(result["flow_id"], {})
        await hass.async_block_till_done()
        assert result["type"] == "create_entry"
        assert result["title"] == "Keller"
        await compile_now(hass)
        assert list(await take(hass)) == [f"{OTHER}salzverbrauch"]


async def test_configure(hass, setup_integration):
    """The menu is only there while there is something to take over."""
    entry = await setup_integration()
    flow = hass.config_entries.options
    result = await flow.async_init(entry.entry_id)
    assert (result["type"], result["step_id"]) == ("form", "settings")

    await compile_now(hass)
    await curve(hass, f"{FIRST}regeneration_count", [7, 8, 10], total=True)
    result = await flow.async_init(entry.entry_id)
    assert result["type"] == "menu"
    result = await flow.async_configure(
        result["flow_id"], {"next_step_id": "old_statistics"}
    )
    assert "regeneration_count" in result["description_placeholders"]["curves"]
    result = await flow.async_configure(result["flow_id"], {})
    assert result["reason"] == "old_statistics_done"
    assert await read(hass, COUNT, "sum") == [0, 1, 3]
    result = await flow.async_init(entry.entry_id)
    assert result["type"] == "form"


async def test_no_statistics_yet(hass, setup_integration):
    entry = await setup_integration()
    await curve(hass, f"{FIRST}regeneration_count", [7, 8, 10], total=True)
    flow = hass.config_entries.options
    result = await flow.async_init(entry.entry_id)
    result = await flow.async_configure(
        result["flow_id"], {"next_step_id": "old_statistics"}
    )
    result = await flow.async_configure(result["flow_id"], {})
    assert result["reason"] == "old_statistics_partly"
    found = await get_instance(hass).async_add_executor_job(get_metadata, hass)
    assert COUNT not in found


def test_as_total():
    """Rounding does not count, a counter starting over does."""
    rows = [{"start": i, "max": v} for i, v in enumerate([5, 8, None, 7.9, 2, 3])]
    assert [r["sum"] for r in _as_total(rows)] == [0, 3, 3, 5, pytest.approx(6)]
