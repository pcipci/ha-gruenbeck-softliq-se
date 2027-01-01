"""The dialogs: adding a softener and changing its settings."""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

from homeassistant.config_entries import (
    SOURCE_REAUTH,
    ConfigEntry,
    ConfigFlow,
    ConfigFlowResult,
    OptionsFlow,
)
from homeassistant.const import CONF_PASSWORD, CONF_USERNAME
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.selector import (
    TextSelector,
    TextSelectorConfig,
    TextSelectorType,
)
from pygruenbeck_cloud import PyGruenbeckCloud
import voluptuous as vol

from .const import (
    CONF_DEVICE_ID,
    CONF_SCAN_INTERVAL,
    DEFAULT_SCAN_INTERVAL,
    DOMAIN,
    LOGGER,
    SCAN_INTERVAL_RANGE,
)
from .old_statistics import (
    OldCurve,
    async_find_left,
    async_request,
    async_take_over,
    describe,
)

CONF_TAKE_OVER = "take_over"

PASSWORD = TextSelector(
    TextSelectorConfig(
        type=TextSelectorType.PASSWORD, autocomplete="current-password"
    )
)
LOGIN_SCHEMA = vol.Schema(
    {vol.Required(CONF_USERNAME): str, vol.Required(CONF_PASSWORD): PASSWORD}
)
REAUTH_SCHEMA = vol.Schema({vol.Required(CONF_PASSWORD): PASSWORD})


async def _async_try_login(
    login: Mapping[str, Any], with_devices: bool = False
) -> tuple[str | None, list[Any]]:
    """Log in once. Returns the key of an error message and the softeners."""
    api = PyGruenbeckCloud(login[CONF_USERNAME], login[CONF_PASSWORD])
    try:
        if not await api.login():
            return "invalid_auth", []
        if not with_devices:
            return None, []
        devices = await api.get_devices()
        return (None if devices else "no_devices"), devices
    except Exception:  # noqa: BLE001 - the library raises many kinds
        LOGGER.exception("Login to the Grünbeck cloud failed")
        return "cannot_connect", []
    finally:
        if api.session:
            await api.close()


@callback
def _async_save(hass: HomeAssistant, entry: ConfigEntry, **changes: Any) -> None:
    """Save a password that works and start the integration again with it."""
    listening = bool(entry.update_listeners)
    changed = hass.config_entries.async_update_entry(entry, **changes)
    # A running integration restarts by itself when something has changed
    if not (changed and listening):
        hass.config_entries.async_schedule_reload(entry.entry_id)


class GruenbeckFlowHandler(ConfigFlow, domain=DOMAIN):
    """Add a softener: log in, choose it, maybe take over old statistics."""

    def __init__(self) -> None:
        """Nothing is known yet."""
        self._login: dict[str, Any] = {}
        self._devices: dict[str, Any] = {}
        self.device: Any = None
        self.old_curves: list[OldCurve] = []

    @staticmethod
    @callback
    def async_get_options_flow(config_entry: ConfigEntry) -> OptionsFlow:
        """Return the dialog behind "Configure"."""
        return GruenbeckOptionsFlowHandler(config_entry)

    async def async_step_user(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Ask for the Grünbeck account."""
        errors = {}
        if user_input is not None:
            error, devices = await _async_try_login(user_input, with_devices=True)
            if error is None:
                self._login = user_input
                self._devices = {device.id: device for device in devices}
                return await self.async_step_device()
            errors["base"] = error
        return self.async_show_form(
            step_id="user", data_schema=LOGIN_SCHEMA, errors=errors
        )

    async def async_step_reauth(
        self, entry_data: Mapping[str, Any]
    ) -> ConfigFlowResult:
        """The cloud no longer accepts the stored password."""
        return await self.async_step_reauth_confirm()

    async def async_step_reauth_confirm(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Ask for the new password and try it."""
        entry = self._get_reauth_entry()
        errors = {}
        if user_input is not None:
            data = {**entry.data, CONF_PASSWORD: user_input[CONF_PASSWORD]}
            error, _ = await _async_try_login(data)
            if error is None:
                _async_save(self.hass, entry, data=data)
                return self.async_abort(reason="reauth_successful")
            errors["base"] = error
        return self.async_show_form(
            step_id="reauth_confirm",
            data_schema=REAUTH_SCHEMA,
            description_placeholders={"username": entry.data[CONF_USERNAME]},
            errors=errors,
        )

    async def async_step_device(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Ask which softener of the account it is."""
        if user_input is None:
            names = {
                key: f"{device.name} ({device.series} - {key})"
                for key, device in self._devices.items()
            }
            choice = vol.Required(CONF_DEVICE_ID, default=next(iter(names)))
            return self.async_show_form(
                step_id="device", data_schema=vol.Schema({choice: vol.In(names)})
            )

        self.device = self._devices[user_input[CONF_DEVICE_ID]]
        await self.async_set_unique_id(self.device.id)
        self._abort_if_unique_id_configured()
        self.old_curves = await async_find_left(
            self.hass, self.device.id, self.device.serial_number, setup=True
        )
        if self.old_curves:
            return await self.async_step_old_statistics()
        return await self._async_create(take_over=False)

    async def async_step_old_statistics(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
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

    async def _async_create(self, take_over: bool) -> ConfigFlowResult:
        """Finish the dialog."""
        await async_request(self.hass, self.device.id, take_over)
        return self.async_create_entry(
            title=self.device.name,
            data={**self._login, CONF_DEVICE_ID: self.device.id},
            options={CONF_SCAN_INTERVAL: DEFAULT_SCAN_INTERVAL},
        )


class GruenbeckOptionsFlowHandler(OptionsFlow):
    """Change password and interval, or take over old statistics later."""

    def __init__(self, entry: ConfigEntry) -> None:
        """Remember which softener it is about."""
        self._entry = entry
        self._old_curves: list[OldCurve] = []

    @property
    def _device(self) -> tuple[str, str | None]:
        """Return the cloud id and the serial number of the softener."""
        coordinator = self.hass.data.get(DOMAIN, {}).get(self._entry.entry_id)
        info = ((coordinator and coordinator.data) or {}).get("_info") or {}
        return self._entry.data[CONF_DEVICE_ID], info.get("serialNumber")

    async def async_step_init(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
        """Show the settings, or a menu if there are curves to take over."""
        self._old_curves = await async_find_left(self.hass, *self._device)
        if self._old_curves:
            return self.async_show_menu(
                step_id="init", menu_options=["settings", "old_statistics"]
            )
        return await self.async_step_settings()

    async def async_step_old_statistics(
        self, user_input: dict[str, Any] | None = None
    ) -> ConfigFlowResult:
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
    ) -> ConfigFlowResult:
        """Ask for interval and password; the stored password is not shown."""
        errors = {}
        if user_input is not None:
            options = {CONF_SCAN_INTERVAL: user_input[CONF_SCAN_INTERVAL]}
            password = user_input.get(CONF_PASSWORD)
            if password and password != self._entry.data[CONF_PASSWORD]:
                data = {**self._entry.data, CONF_PASSWORD: password}
                error, _ = await _async_try_login(data)
                if error is None:
                    _async_save(self.hass, self._entry, data=data, options=options)
                    # Home Assistant need not ask for it any more
                    for flow in self._entry.async_get_active_flows(
                        self.hass, {SOURCE_REAUTH}
                    ):
                        self.hass.config_entries.flow.async_abort(flow["flow_id"])
                else:
                    errors["base"] = error
            if not errors:
                return self.async_create_entry(data=options)

        low, high = SCAN_INTERVAL_RANGE
        minutes = self._entry.options.get(CONF_SCAN_INTERVAL, DEFAULT_SCAN_INTERVAL)
        return self.async_show_form(
            step_id="settings",
            data_schema=vol.Schema(
                {
                    vol.Optional(CONF_PASSWORD): PASSWORD,
                    vol.Required(CONF_SCAN_INTERVAL, default=minutes): vol.All(
                        vol.Coerce(int), vol.Range(min=low, max=high)
                    ),
                }
            ),
            errors=errors,
        )
