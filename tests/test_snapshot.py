"""Every entity of three models, compared with what earlier versions created.

Ids, units, classes, states and attributes must not change by accident:
history, dashboards and automations of the users hang on them. After a wanted
change write the file again with  UPDATE_ENTITIES=1 pytest tests/test_snapshot.py
"""

from __future__ import annotations

import json
import os
from datetime import timedelta
from pathlib import Path

import pytest
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er

from .conftest import DOMAIN

FILE = Path(__file__).parent / "fixtures" / "entities.json"


def _model(data: dict, model: str) -> None:
    """Turn the recorded SE21 into another model."""
    number, series = {
        "SE21": (121, "softliQ.SE"),
        "SE18": (118, "softliQ.SE"),
        "SD": (21, "softliQ.SD"),
    }[model]
    for part in ("update", "info"):
        data[part].update(type=number, series=series)
    if model == "SD":
        # A second exchanger and fields the SE does not report
        data["update"].update(
            mcountwater2=7, mcurrent=12, mmaint=30, mhardsoftw=4, mlifeadsorb=80,
            mflowmax=33.5, mendreg1="02:10", mendreg2="03:10", mregpercent1=0,
            mremregstep=0,
        )


@pytest.mark.parametrize("model", ["SE21", "SE18", "SD"])
async def test_entities(
    hass, hass_storage, setup_integration, cloud_data, freezer, model
):
    """Set up, use water on one exchanger after the other, regenerate."""
    await hass.config.async_set_time_zone("Europe/Berlin")
    freezer.move_to("2026-11-05 12:20:00+01:00")
    _model(cloud_data, model)
    entry = await setup_integration("en")
    coordinator = hass.data[DOMAIN][entry.entry_id]
    update = cloud_data["update"]
    seen = {}

    def note(step: str) -> None:
        for state in hass.states.async_all():
            seen.setdefault(state.entity_id, {})[step] = state.state

    note("start")
    first, second = update["mrescapa1"], update["mRescapa2"]
    for step, change in {
        "water": {"mrescapa1": first - 50.5},
        "second": {"mRescapa2": second - 20},
        "regeneration": {"mrescapa1": 0, "mregstatus": 20},
        "phase": {"mregstatus": 50},
        "done": {
            "mrescapa1": first + 900, "mregstatus": 0,
            "mcountreg": update["mcountreg"] + 1,
        },
        "odd": {"mrescapa1": None, "msaltrange": None, "mregstatus": None},
        "salt": {"mrescapa1": first + 800, "msaltrange": False, "mregstatus": 0},
        "refill": {"msaltrange": True},
    }.items():
        update.update(change)
        freezer.tick(timedelta(minutes=10))
        await coordinator.async_refresh()
        await hass.async_block_till_done()
        note(step)

    devices = {d.id: d for d in dr.async_get(hass).devices.values()}
    found = {}
    for entity in er.async_entries_for_config_entry(er.async_get(hass), entry.entry_id):
        device = devices[entity.device_id]
        state = hass.states.get(entity.entity_id)
        found[entity.entity_id] = {
            "unique_id": entity.unique_id,
            "translation_key": entity.translation_key,
            "category": entity.entity_category,
            "disabled": entity.disabled_by,
            "device": [device.name, device.model, sorted(map(list, device.identifiers))],
            "states": list((seen.get(entity.entity_id) or {}).values()),
            "attributes": dict(state.attributes) if state else None,
        }
    found = json.loads(json.dumps(found, default=str, sort_keys=True))

    known = json.loads(FILE.read_text()) if FILE.exists() else {}
    if os.environ.get("UPDATE_ENTITIES"):
        known[model] = found
        FILE.write_text(json.dumps(known, indent=1, sort_keys=True, ensure_ascii=False) + "\n")
    assert found == known[model]
