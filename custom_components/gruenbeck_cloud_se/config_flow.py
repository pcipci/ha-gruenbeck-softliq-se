"""Config flow for Grünbeck softliQ SE integration."""
from __future__ import annotations

from typing import Any
import voluptuous as vol

from homeassistant import config_entries
from homeassistant.const import CONF_PASSWORD, CONF_USERNAME
from homeassistant.core import callback
from homeassistant.data_entry_flow import FlowResult
from pygruenbeck_cloud import PyGruenbeckCloud

from .const import DOMAIN, CONF_DEVICE_ID, LOGGER, CONF_SCAN_INTERVAL, DEFAULT_SCAN_INTERVAL
from .old_statistics import (
    OldCurve,
    async_find_left,
    async_request,
    async_take_over,
    describe,
)

CONF_TAKE_OVER = "take_over"


class GruenbeckFlowHandler(config_entries.ConfigFlow, domain=DOMAIN):
    """Handle a config flow for Grünbeck Cloud SE."""

    VERSION = 1

    def __init__(self) -> None:
        """Initialize the flow."""
        self.username: str | None = None
        self.password: str | None = None
        self.devices: list[Any] = []
        self.device: Any = None
        self.old_curves: list[OldCurve] = []

    async def async_step_user(
        self, user_input: dict[str, Any] | None = None
    ) -> FlowResult:
        """Handle the initial step."""
        errors: dict[str, str] = {}

        if user_input is not None:
            self.username = user_input[CONF_USERNAME]
            self.password = user_input[CONF_PASSWORD]

            # Validate credentials by trying to login
            gb = PyGruenbeckCloud(self.username, self.password)
            try:
                success = await gb.login()
                if not success:
                    errors["base"] = "invalid_auth"
                else:
                    # Fetch devices
                    self.devices = await gb.get_devices()
                    if not self.devices:
                        errors["base"] = "no_devices"
                    else:
                        # Proceed to device selection step
                        return await self.async_step_device()
            except Exception as err:  # pylint: disable=broad-except
                LOGGER.exception("Unexpected exception during login: %s", err)
                errors["base"] = "cannot_connect"
            finally:
                if gb.session:
                    await gb.close()

        return self.async_show_form(
            step_id="user",
            data_schema=vol.Schema(
                {
                    vol.Required(CONF_USERNAME): str,
                    vol.Required(CONF_PASSWORD): str,
                }
            ),
            errors=errors,
        )

    async def async_step_device(
        self, user_input: dict[str, Any] | None = None
    ) -> FlowResult:
        """Handle device selection."""
        errors: dict[str, str] = {}

        if user_input is not None:
            device_id = user_input[CONF_DEVICE_ID]

            # Check if this device is already configured
            await self.async_set_unique_id(device_id)
            self._abort_if_unique_id_configured()

            # Find selected device
            self.device = next(d for d in self.devices if d.id == device_id)
            self.old_curves = await async_find_left(
                self.hass, device_id, self.device.serial_number, setup=True
            )
            if self.old_curves:
                return await self.async_step_old_statistics()
            return await self._async_create(take_over=False)

        # Build dropdown options
        device_options = {
            device.id: f"{device.name} ({device.series} - {device.id})"
            for device in self.devices
        }

        return self.async_show_form(
            step_id="device",
            data_schema=vol.Schema(
                {
                    vol.Required(
                        CONF_DEVICE_ID,
                        default=list(device_options.keys())[0]
                        if device_options
                        else None,
                    ): vol.In(device_options),
                }
            ),
            errors=errors,
        )

    async def async_step_old_statistics(
        self, user_input: dict[str, Any] | None = None
    ) -> FlowResult:
        """Offer to continue the curves of a former integration."""
        if user_input is not None:
            return await self._async_create(user_input[CONF_TAKE_OVER])

        return self.async_show_form(
            step_id="old_statistics",
            data_schema=vol.Schema(
                {vol.Required(CONF_TAKE_OVER, default=True): bool}
            ),
            description_placeholders={
                "curves": describe(self.hass, self.old_curves)
            },
        )

    async def _async_create(self, take_over: bool) -> FlowResult:
        """Create the entry of the selected device."""
        await async_request(self.hass, self.device.id, take_over)
        return self.async_create_entry(
            title=self.device.name,
            data={
                CONF_USERNAME: self.username,
                CONF_PASSWORD: self.password,
                CONF_DEVICE_ID: self.device.id,
            },
            options={
                CONF_SCAN_INTERVAL: DEFAULT_SCAN_INTERVAL,
            },
        )

    @staticmethod
    @callback
    def async_get_options_flow(
        config_entry: config_entries.ConfigEntry,
    ) -> config_entries.OptionsFlow:
        """Create the options flow."""
        return GruenbeckOptionsFlowHandler(config_entry)


class GruenbeckOptionsFlowHandler(config_entries.OptionsFlow):
    """Handle options flow for Grünbeck Cloud SE."""

    def __init__(self, config_entry: config_entries.ConfigEntry) -> None:
        """Initialize options flow."""
        self._entry = config_entry
        self._old_curves: list[OldCurve] = []

    @property
    def _device(self) -> tuple[str, str | None]:
        """Return the cloud id and the serial number of the softener."""
        coordinator = self.hass.data.get(DOMAIN, {}).get(self._entry.entry_id)
        info = ((coordinator and coordinator.data) or {}).get("_info") or {}
        return self._entry.data[CONF_DEVICE_ID], info.get("serialNumber")

    async def async_step_init(
        self, user_input: dict[str, Any] | None = None
    ) -> FlowResult:
        """Show the settings, or a menu if there are curves to take over."""
        self._old_curves = await async_find_left(self.hass, *self._device)
        if self._old_curves:
            return self.async_show_menu(
                step_id="init", menu_options=["settings", "old_statistics"]
            )
        return await self.async_step_settings()

    async def async_step_old_statistics(
        self, user_input: dict[str, Any] | None = None
    ) -> FlowResult:
        """Show the curves and take them over once confirmed."""
        if user_input is None:
            return self.async_show_form(
                step_id="old_statistics",
                data_schema=vol.Schema({}),
                description_placeholders={
                    "curves": describe(self.hass, self._old_curves)
                },
            )
        result = await async_take_over(self.hass, *self._device)
        done = [t.old for t in result if t.done]
        complete = len({c.statistic_id for c in done}) == len(self._old_curves)
        return self.async_abort(
            reason="old_statistics_done" if complete else "old_statistics_partly",
            description_placeholders={
                "count": str(len(done)),
                "total": str(len(self._old_curves)),
            },
        )

    async def async_step_settings(
        self, user_input: dict[str, Any] | None = None
    ) -> FlowResult:
        """Manage the options."""
        errors: dict[str, str] = {}

        if user_input is not None:
            new_password = user_input.get(CONF_PASSWORD, self._entry.data.get(CONF_PASSWORD))
            new_scan_interval = user_input.get(CONF_SCAN_INTERVAL, self._entry.options.get(CONF_SCAN_INTERVAL, DEFAULT_SCAN_INTERVAL))

            # Validate polling interval (minutes, range 10-60)
            if not (10 <= new_scan_interval <= 60):
                errors["base"] = "invalid_scan_interval"
            else:
                # Validate new credentials by trying to login if password changed
                if new_password != self._entry.data.get(CONF_PASSWORD):
                    gb = PyGruenbeckCloud(self._entry.data.get(CONF_USERNAME), new_password)
                    try:
                        success = await gb.login()
                        if not success:
                            errors["base"] = "invalid_auth"
                    except Exception:
                        errors["base"] = "cannot_connect"
                    finally:
                        if gb.session:
                            await gb.close()

                if not errors:
                    # Update config entry data for password
                    new_data = dict(self._entry.data)
                    new_data[CONF_PASSWORD] = new_password
                    self.hass.config_entries.async_update_entry(
                        self._entry, data=new_data
                    )

                    # Save scan interval in options
                    return self.async_create_entry(
                        title="",
                        data={
                            CONF_SCAN_INTERVAL: new_scan_interval,
                        },
                    )

        # Current values
        current_password = self._entry.data.get(CONF_PASSWORD)
        current_scan_interval = self._entry.options.get(
            CONF_SCAN_INTERVAL, DEFAULT_SCAN_INTERVAL
        )

        return self.async_show_form(
            step_id="settings",
            data_schema=vol.Schema(
                {
                    vol.Required(
                        CONF_PASSWORD, default=current_password
                    ): str,
                    vol.Required(
                        CONF_SCAN_INTERVAL, default=current_scan_interval
                    ): vol.All(vol.Coerce(int), vol.Range(min=10, max=60)),
                }
            ),
            errors=errors,
        )
