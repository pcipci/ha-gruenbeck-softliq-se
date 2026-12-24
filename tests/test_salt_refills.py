"""Salt refills: detected, entered by hand, merged and removed."""

from datetime import timedelta
from types import SimpleNamespace

import pytest
import voluptuous as vol
from homeassistant.exceptions import ServiceValidationError
from homeassistant.util import dt as dt_util

from custom_components.gruenbeck_cloud_se.const import DOMAIN
from custom_components.gruenbeck_cloud_se.coordinator import (
    SALT_REFILL_HISTORY_SIZE,
    GruenbeckDataUpdateCoordinator,
)
from custom_components.gruenbeck_cloud_se.services import async_register_services


@pytest.fixture
def softener(hass):
    c = GruenbeckDataUpdateCoordinator(
        hass, SimpleNamespace(session=None), "SN1", 10
    )
    hass.data[DOMAIN] = {"entry": c}
    async_register_services(hass)
    return c


async def add(hass, **data):
    await hass.services.async_call(DOMAIN, "add_salt_refill", data, blocking=True)


async def remove(hass, **data):
    await hass.services.async_call(DOMAIN, "remove_salt_refill", data, blocking=True)


async def test_entered_refill_is_stored_and_not_counted_twice(hass, softener):
    await add(hass, amount=25)
    softener.record_salt_refill()  # the warning goes away a little later
    await hass.async_block_till_done()
    assert [(e["kg"], e["detected"]) for e in softener.salt_refill_log] == [(25, False)]

    again = GruenbeckDataUpdateCoordinator(
        hass, SimpleNamespace(session=None), "SN1", 10
    )
    await again.async_load_salt_refills()
    assert again.salt_refill_log == softener.salt_refill_log


async def test_amount_is_added_to_the_detected_refill(hass, softener):
    softener.record_salt_refill()
    await add(hass, amount=10)
    assert [(e["kg"], e["detected"]) for e in softener.salt_refill_log] == [(10, True)]
    # A second refill on the same day is a new one
    await add(hass, amount=5)
    assert [e["kg"] for e in softener.salt_refill_log] == [10, 5]


async def test_warning_cleared_after_a_refill_entered_for_yesterday(hass, softener):
    softener.record_salt_refill()
    yesterday = dt_util.now() - timedelta(days=1)
    await add(hass, amount=25, time=yesterday.isoformat())
    assert len(softener.salt_refill_log) == 1


async def test_order_limit_and_future(hass, softener):
    now = dt_util.now()
    for days in (40, 10, 25):
        await add(hass, time=(now - timedelta(days=days)).isoformat())
    times = softener.salt_refills
    assert times == sorted(times) and len(times) == 3
    with pytest.raises(ServiceValidationError):
        await add(hass, time=(now + timedelta(days=1)).isoformat())
    with pytest.raises(vol.Invalid):
        await add(hass, amount=0)
    for _ in range(SALT_REFILL_HISTORY_SIZE + 3):
        await add(hass, amount=1)
    assert len(softener.salt_refill_log) == SALT_REFILL_HISTORY_SIZE


async def test_remove(hass, softener):
    softener.record_salt_refill()
    detected = softener.salt_refills[0]
    with pytest.raises(ServiceValidationError):
        await remove(hass, time=detected)  # nothing was entered
    await add(hass, amount=25)
    await remove(hass, time=detected)
    assert softener.salt_refill_log == [{"time": detected, "detected": True}]
    old = (dt_util.now() - timedelta(days=30)).isoformat()
    await add(hass, time=old)
    await remove(hass, time=softener.salt_refills[0])
    assert softener.salt_refills == [detected]


async def test_times_of_earlier_versions(hass, softener):
    await softener._refills_store.async_save(
        {"refills": ["2026-10-01T10:00+02:00", "junk"]}
    )
    await softener.async_load_salt_refills()
    assert softener.salt_refill_log == [
        {"time": "2026-10-01T10:00+02:00", "detected": True}
    ]


async def test_several_softeners_need_a_device(hass, softener):
    hass.data[DOMAIN]["other"] = softener
    with pytest.raises(ServiceValidationError):
        await add(hass, amount=25)
    with pytest.raises(ServiceValidationError):
        await add(hass, amount=25, device_id="unknown")
