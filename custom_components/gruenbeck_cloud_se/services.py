"""Actions of the integration: enter and remove salt refills."""

from __future__ import annotations

from datetime import datetime

import voluptuous as vol
from homeassistant.const import ATTR_DEVICE_ID
from homeassistant.core import HomeAssistant, ServiceCall, callback
from homeassistant.exceptions import ServiceValidationError
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers import device_registry as dr

from .const import DOMAIN
from .coordinator import GruenbeckDataUpdateCoordinator

SERVICE_ADD_SALT_REFILL = "add_salt_refill"
SERVICE_REMOVE_SALT_REFILL = "remove_salt_refill"
ATTR_TIME = "time"
ATTR_AMOUNT = "amount"

ADD_SCHEMA = vol.Schema(
    {
        vol.Optional(ATTR_DEVICE_ID): cv.string,
        vol.Optional(ATTR_TIME): cv.datetime,
        vol.Optional(ATTR_AMOUNT): vol.All(
            vol.Coerce(float), vol.Range(min=0.1, max=100)
        ),
    }
)
REMOVE_SCHEMA = vol.Schema(
    {vol.Optional(ATTR_DEVICE_ID): cv.string, vol.Required(ATTR_TIME): cv.datetime}
)


def _coordinator(
    hass: HomeAssistant, device_id: str | None
) -> GruenbeckDataUpdateCoordinator:
    """Return the softener of a device, the only one without a device."""
    coordinators = hass.data.get(DOMAIN, {})
    if device_id is None:
        if len(coordinators) == 1:
            return next(iter(coordinators.values()))
        raise ServiceValidationError("Select the softener with device_id")
    device = dr.async_get(hass).async_get(device_id)
    for entry_id in device.config_entries if device else ():
        if entry_id in coordinators:
            return coordinators[entry_id]
    raise ServiceValidationError("This device is no loaded Grünbeck softener")


@callback
def async_register_services(hass: HomeAssistant) -> None:
    """Register the actions."""

    async def add(call: ServiceCall) -> None:
        when: datetime | None = call.data.get(ATTR_TIME)
        await _coordinator(
            hass, call.data.get(ATTR_DEVICE_ID)
        ).async_add_salt_refill(when, call.data.get(ATTR_AMOUNT))

    async def remove(call: ServiceCall) -> None:
        await _coordinator(
            hass, call.data.get(ATTR_DEVICE_ID)
        ).async_remove_salt_refill(call.data[ATTR_TIME])

    hass.services.async_register(DOMAIN, SERVICE_ADD_SALT_REFILL, add, ADD_SCHEMA)
    hass.services.async_register(
        DOMAIN, SERVICE_REMOVE_SALT_REFILL, remove, REMOVE_SCHEMA
    )
