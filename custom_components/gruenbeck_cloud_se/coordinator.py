"""DataUpdateCoordinator for Grünbeck softliQ SE."""
from __future__ import annotations

from datetime import date, datetime, timedelta
from typing import Any

from homeassistant.core import CALLBACK_TYPE, HomeAssistant
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError
from homeassistant.helpers.event import async_call_later
from homeassistant.helpers.storage import Store
from homeassistant.helpers.update_coordinator import DataUpdateCoordinator, UpdateFailed
from homeassistant.util import dt as dt_util
from pygruenbeck_cloud import PyGruenbeckCloud

from .const import (
    API_BASE_URL,
    API_VERSION,
    DOMAIN,
    EXTRA_SCAN_INTERVAL,
    LIVE_MODE_DURATION,
    LIVE_MODE_INTERVAL,
    LOGGER,
    REGENERATION_TRACKING_INTERVAL,
    REGENERATION_TRACKING_MAX,
)
from .models import DeviceFeatures, device_features

# Fields of the /update payload that are not device measurements
IGNORED_CHANGE_KEYS = {"id", "name", "serialNumber", "series", "type", "register", "isRegistered"}

# Plain cloud endpoints (no realtime commands to the device).
# Key in coordinator data -> endpoint suffix
EXTRA_ENDPOINTS = {
    "_info": "",
    "_parameters": "/parameters",
    "_water": "/measurements/water",
    "_salt": "/measurements/salt",
}

# Sources watched for changed settings: device info and parameters.
# Fields that change on their own are ignored.
WATCHED_CHANGE_SOURCES = ("_info", "_parameters")
IGNORED_SETTING_KEYS = {"pdate", "regMo1", "$pending"}
MAX_SETTING_CHANGES = 50
SALT_REFILL_HISTORY_SIZE = 20
# The salt warning may go away some time after the refill
SALT_REFILL_SAME = timedelta(days=3)
WATER_METER_HISTORY_SIZE = 20


def _parse_time(value: Any) -> datetime | None:
    """Return an ISO time as local time, None if it is not one."""
    parsed = dt_util.parse_datetime(str(value)) if value else None
    return dt_util.as_local(parsed) if parsed else None


class GruenbeckDataUpdateCoordinator(DataUpdateCoordinator[dict[str, Any]]):
    """Class to manage fetching Grünbeck Cloud data."""

    def __init__(
        self,
        hass: HomeAssistant,
        api: PyGruenbeckCloud,
        device_id: str,
        scan_interval: int,
    ) -> None:
        """Initialize the coordinator."""
        self.api = api
        self.device_id = device_id
        # Daily water values counted by the water total sensor (ISO date -> L)
        self.water_days: dict[str, float] = {}
        # Daily salt values counted by the salt total sensor (ISO date -> g)
        self.salt_days: dict[str, float] = {}
        # Daily retained lime counted by the lime total sensor (ISO date -> g)
        self.lime_days: dict[str, float] = {}

        # Cached results of the plain cloud endpoints
        self.extra_data: dict[str, Any] = {}
        self._extra_last_fetch: datetime | None = None

        # Detection of frozen cloud data
        self._last_update_data: dict[str, Any] | None = None
        self.last_data_change: datetime | None = None
        self.last_poll: datetime | None = None

        # Live mode
        self._default_interval = timedelta(minutes=scan_interval)
        self._live_mode_unsub: CALLBACK_TYPE | None = None

        # Dates of the last maintenance and inspection. The cloud does not
        # know them, so they are stored locally.
        self.service_dates: dict[str, date | None] = {
            "maintenance": None,
            "inspection": None,
        }
        self._service_store: Store = Store(
            hass, 1, f"{DOMAIN}_{device_id}_service_dates"
        )

        # Times when salt was refilled, detected when the salt warning goes away
        # Oldest first: time, detected (or entered by hand) and maybe kg
        self.salt_refill_log: list[dict[str, Any]] = []
        self._refills_store: Store = Store(
            hass, 1, f"{DOMAIN}_{device_id}_salt_refills"
        )

        # Water meter adjustments: offset between the calculated water
        # consumption and the real meter (litres) and the log of adjustments
        self.calculated_water_l: float | None = None
        self.meter_offset_l: float | None = None
        self.meter_adjustments: list[dict[str, Any]] = []
        self._meter_store: Store = Store(
            hass, 1, f"{DOMAIN}_{device_id}_water_meter"
        )

        # Log of changed settings, e.g. to find out which parameter an app
        # option corresponds to
        self.setting_changes: list[dict[str, Any]] = []
        self._changes_store: Store = Store(
            hass, 1, f"{DOMAIN}_{device_id}_setting_changes"
        )

        # Faster polling while a regeneration is running (switch, default off)
        self.track_regeneration = False
        self._regeneration_started: datetime | None = None

        super().__init__(
            hass,
            LOGGER,
            name=DOMAIN,
            update_interval=timedelta(minutes=scan_interval),
        )

    def _headers(self, token: str) -> dict[str, str]:
        """Return request headers."""
        return {
            "Authorization": f"Bearer {token}",
            "User-Agent": "pygruenbeck_cloud",
            "Accept": "application/json",
        }

    async def _async_fetch_extra_data(self, token: str) -> None:
        """Fetch device info, parameters and daily measurements.

        These endpoints only read the cloud cache and do not wake up the
        device, so they are safe with respect to rate limiting. Failures are
        logged and the previous values are kept.
        """
        now = dt_util.utcnow()
        if self._extra_last_fetch is not None and now - self._extra_last_fetch < timedelta(
            minutes=EXTRA_SCAN_INTERVAL
        ):
            return

        url_base = f"{API_BASE_URL}/{self.device_id}"
        for data_key, endpoint in EXTRA_ENDPOINTS.items():
            url = f"{url_base}{endpoint}?api-version={API_VERSION}"
            try:
                async with self.api.session.get(
                    url, headers=self._headers(token)
                ) as resp:
                    if resp.status != 200:
                        LOGGER.debug(
                            "HTTP error %d during GET %s: %s",
                            resp.status,
                            endpoint or "/",
                            await resp.text(),
                        )
                        continue
                    new = await resp.json()
                    if data_key in WATCHED_CHANGE_SOURCES:
                        self._record_setting_changes(
                            data_key, self.extra_data.get(data_key), new
                        )
                    self.extra_data[data_key] = new
            except Exception as err:  # noqa: BLE001
                LOGGER.debug("Exception during GET %s: %s", endpoint or "/", err)

        self._extra_last_fetch = now
        if self._changes_dirty:
            self._changes_dirty = False
            self._changes_store.async_delay_save(
                lambda: {"changes": self.setting_changes}, 5
            )

    _changes_dirty = False

    def _record_setting_changes(
        self, source: str, old: Any, new: Any
    ) -> None:
        """Remember which settings changed since the last fetch."""
        if not isinstance(old, dict) or not isinstance(new, dict):
            return
        time = dt_util.now().isoformat(timespec="seconds")
        for key in sorted(set(old) | set(new)):
            if key in IGNORED_SETTING_KEYS or old.get(key) == new.get(key):
                continue
            self.setting_changes.insert(
                0,
                {
                    "time": time,
                    "source": source.lstrip("_"),
                    "key": key,
                    "old": old.get(key),
                    "new": new.get(key),
                },
            )
            LOGGER.info("Setting %s changed", key)
            self._changes_dirty = True
        del self.setting_changes[MAX_SETTING_CHANGES:]

    async def async_load_setting_changes(self) -> None:
        """Load the stored log of changed settings."""
        stored = await self._changes_store.async_load() or {}
        changes = stored.get("changes")
        if isinstance(changes, list):
            self.setting_changes = changes[:MAX_SETTING_CHANGES]

    async def async_refresh_settings(self) -> None:
        """Fetch device info and parameters now, without waking the device."""
        try:
            token = await self.api._get_web_access_token()
            if self.api.session is None or self.api.session.closed:
                await self.api.login()
                token = await self.api._get_web_access_token()
        except Exception as err:
            raise HomeAssistantError(
                translation_domain=DOMAIN,
                translation_key="command_failed",
                translation_placeholders={"error": str(err)},
            ) from err
        self._extra_last_fetch = None
        await self._async_fetch_extra_data(token)
        if self.data is not None:
            self.async_set_updated_data({**self.data, **self.extra_data})

    async def _async_update_data(self) -> dict[str, Any]:
        """Fetch data from Grünbeck Cloud using the 5-step realtime sequence."""
        try:
            # Get valid token (this automatically logs in or refreshes if expired)
            token = await self.api._get_web_access_token()

            # Make sure we have a session to perform our custom sequence
            if self.api.session is None or self.api.session.closed:
                # If the library closed the session, we re-login to re-create it
                await self.api.login()
                token = await self.api._get_web_access_token()

            # Execute the 5-step sequence
            url_base = f"{API_BASE_URL}/{self.device_id}"
            headers = self._headers(token)

            steps = [
                ("POST", "/realtime/refresh"),
                ("POST", "/realtime/enter"),
                ("GET", "/update"),
                ("POST", "/realtime/leave"),
                ("POST", "/realtime/off"),
            ]

            update_data = None
            for method, endpoint in steps:
                url = f"{url_base}{endpoint}?api-version={API_VERSION}"
                try:
                    if method == "GET":
                        async with self.api.session.get(
                            url, headers=headers
                        ) as resp:
                            if resp.status != 200:
                                LOGGER.warning(
                                    "HTTP error %d during GET %s: %s",
                                    resp.status,
                                    endpoint,
                                    await resp.text(),
                                )
                            elif endpoint == "/update":
                                update_data = await resp.json()
                    else:
                        async with self.api.session.post(
                            url, headers=headers, json={}
                        ) as resp:
                            if resp.status not in (200, 204):
                                LOGGER.warning(
                                    "HTTP error %d during POST %s: %s",
                                    resp.status,
                                    endpoint,
                                    await resp.text(),
                                )
                except Exception as step_err:
                    LOGGER.warning(
                        "Exception during endpoint %s: %s", endpoint, step_err
                    )

            if not update_data:
                raise UpdateFailed("Failed to retrieve real-time update data")


            # Verify the response represents a valid update dictionary
            if not isinstance(update_data, dict):
                raise UpdateFailed(
                    f"Invalid API response format: {type(update_data)}"
                )

            await self._async_fetch_extra_data(token)

            measurements = {
                k: v for k, v in update_data.items() if k not in IGNORED_CHANGE_KEYS
            }
            if measurements != self._last_update_data:
                self._last_update_data = measurements
                self.last_data_change = dt_util.utcnow()

            self._update_regeneration_tracking(update_data)
            self.last_poll = dt_util.utcnow()

            return {**update_data, **self.extra_data}

        except Exception as err:
            raise UpdateFailed(
                f"Error communicating with Grünbeck Cloud API: {err}"
            ) from err

    @property
    def features(self) -> DeviceFeatures:
        """Return the model specific features of the device."""
        return device_features(self.data)

    @property
    def regeneration_tracking_active(self) -> bool:
        """Return True while a regeneration is followed with faster polling."""
        if not self.track_regeneration or self._regeneration_started is None:
            return False
        return dt_util.utcnow() - self._regeneration_started < timedelta(
            minutes=REGENERATION_TRACKING_MAX
        )

    def _update_regeneration_tracking(self, update_data: dict[str, Any]) -> None:
        """Remember when a regeneration started and adjust the interval."""
        try:
            regenerating = int(update_data.get("mregstatus") or 0) != 0
        except (TypeError, ValueError):
            regenerating = False
        if not regenerating:
            self._regeneration_started = None
        elif self._regeneration_started is None:
            self._regeneration_started = dt_util.utcnow()
            if self.track_regeneration:
                LOGGER.info("Regeneration detected, polling every %s seconds",
                            REGENERATION_TRACKING_INTERVAL)
        self._apply_interval()

    def _apply_interval(self) -> None:
        """Set the polling interval for the current mode."""
        if self.live_mode:
            self.update_interval = timedelta(seconds=LIVE_MODE_INTERVAL)
        elif self.regeneration_tracking_active:
            self.update_interval = timedelta(seconds=REGENERATION_TRACKING_INTERVAL)
        else:
            self.update_interval = self._default_interval

    @property
    def live_mode(self) -> bool:
        """Return True while live mode is active."""
        return self._live_mode_unsub is not None

    async def async_start_live_mode(self) -> None:
        """Poll every LIVE_MODE_INTERVAL seconds for LIVE_MODE_DURATION seconds."""
        if self._live_mode_unsub is not None:
            self._live_mode_unsub()
        self._live_mode_unsub = async_call_later(
            self.hass, LIVE_MODE_DURATION, self._async_live_mode_timeout
        )
        self._apply_interval()
        LOGGER.info("Live mode started for %s seconds", LIVE_MODE_DURATION)
        await self.async_refresh()

    async def async_stop_live_mode(self) -> None:
        """Return to the normal polling interval."""
        if self._live_mode_unsub is not None:
            self._live_mode_unsub()
            self._live_mode_unsub = None
        self._apply_interval()
        LOGGER.info("Live mode stopped")
        # Reschedule with the normal interval
        await self.async_refresh()

    async def async_shutdown_live_mode(self) -> None:
        """Cancel the live mode timer on unload."""
        if self._live_mode_unsub is not None:
            self._live_mode_unsub()
            self._live_mode_unsub = None

    async def _async_live_mode_timeout(self, _now: datetime) -> None:
        """Stop live mode after the timeout."""
        self._live_mode_unsub = None
        await self.async_stop_live_mode()

    async def _async_send(self, method: str, endpoint: str, payload: dict[str, Any]) -> Any:
        """Send a command to the cloud and return the JSON response."""
        try:
            token = await self.api._get_web_access_token()
            if self.api.session is None or self.api.session.closed:
                await self.api.login()
                token = await self.api._get_web_access_token()
            url = f"{API_BASE_URL}/{self.device_id}{endpoint}?api-version={API_VERSION}"
            headers = {**self._headers(token), "Content-Type": "application/json"}
            async with self.api.session.request(
                method, url, headers=headers, json=payload
            ) as resp:
                try:
                    response = await resp.json(content_type=None)
                except ValueError:
                    response = await resp.text()
                if resp.status not in (200, 202, 204):
                    raise HomeAssistantError(
                        translation_domain=DOMAIN,
                        translation_key="command_failed",
                        translation_placeholders={"error": f"HTTP {resp.status}: {response}"},
                    )
                return response
        except HomeAssistantError:
            raise
        except Exception as err:
            raise HomeAssistantError(
                translation_domain=DOMAIN,
                translation_key="command_failed",
                translation_placeholders={"error": str(err)},
            ) from err

    async def async_set_parameter(self, key: str, value: Any) -> None:
        """Change a single device parameter."""
        response = await self._async_send("PATCH", "/parameters", {key: value})
        if isinstance(response, dict) and "error" in response:
            raise HomeAssistantError(
                translation_domain=DOMAIN,
                translation_key="command_failed",
                translation_placeholders={"error": str(response["error"])},
            )
        params = dict(self.extra_data.get("_parameters") or {})
        if isinstance(response, dict) and key in response:
            params = response
        else:
            params[key] = value
        self.extra_data["_parameters"] = params
        if self.data is not None:
            self.async_set_updated_data({**self.data, "_parameters": params})
        LOGGER.info("Parameter %s set to %s", key, value)

    async def async_load_service_dates(self) -> None:
        """Load the locally stored maintenance and inspection dates."""
        stored = await self._service_store.async_load() or {}
        for kind in self.service_dates:
            try:
                self.service_dates[kind] = date.fromisoformat(stored[kind])
            except (KeyError, TypeError, ValueError):
                self.service_dates[kind] = None

    def daily_values(self, kind: str) -> list[dict[str, Any]] | None:
        """Return the daily values for the dashboard card.

        kind is "water" (litres), "salt" (grams) or "lime" (grams retained).
        Each entry is {"date": "YYYY-MM-DD", "value": number}. Salt and lime
        also contain the days the total sensors remember, because the cloud
        only keeps a limited history. None if there is nothing.
        """
        data = self.data or {}
        if kind == "water":
            entries = data.get("_water")
            return entries if isinstance(entries, list) else None
        if kind == "salt":
            remembered, source, field = self.salt_days, "_salt", "value"
        else:
            remembered, source, field = self.lime_days, "_water", "limeRetained"
        days = dict(remembered)
        for entry in data.get(source) or []:
            if isinstance(entry, dict) and entry.get("date"):
                days.setdefault(str(entry["date"])[:10], entry.get(field))
        if not days:
            return None
        return [{"date": day, "value": value} for day, value in days.items()]

    @property
    def salt_refills(self) -> list[str]:
        """Return the times of the salt refills, oldest first."""
        return [entry["time"] for entry in self.salt_refill_log]

    async def async_load_salt_refills(self) -> None:
        """Load the stored salt refills."""
        stored = await self._refills_store.async_load() or {}
        log = stored.get("log")
        if isinstance(log, list):
            # Versions 0.4.0 to 0.8.0 could store a detected refill many times
            by_time: dict[str, dict[str, Any]] = {}
            for entry in log:
                if isinstance(entry, dict) and _parse_time(entry.get("time")):
                    if entry["time"] not in by_time or "kg" in entry:
                        by_time[entry["time"]] = entry
            self.salt_refill_log = list(by_time.values())
        else:
            self.restore_salt_refills(stored.get("refills"))

    def restore_salt_refills(self, times: Any) -> None:
        """Take over the refill times of earlier versions (all detected)."""
        if isinstance(times, list):
            self.salt_refill_log = [
                {"time": str(t), "detected": True} for t in times if _parse_time(t)
            ][-SALT_REFILL_HISTORY_SIZE:]

    async def _async_save_salt_refills(self) -> None:
        """Store the refills and tell the entities."""
        self.async_update_listeners()
        # The plain times are kept for earlier versions of the integration
        await self._refills_store.async_save(
            {"refills": self.salt_refills, "log": self.salt_refill_log}
        )

    def _insert_salt_refill(self, entry: dict[str, Any]) -> None:
        """Insert a refill in the order of time."""
        self.salt_refill_log.append(entry)
        self.salt_refill_log.sort(key=lambda e: _parse_time(e["time"]))
        del self.salt_refill_log[:-SALT_REFILL_HISTORY_SIZE]

    def record_salt_refill(self) -> None:
        """Remember a refill detected by the salt warning going away.

        Not if it was entered by hand shortly before: the warning goes away
        because of that refill.
        """
        now = dt_util.now()
        if any(
            not e.get("detected")
            and timedelta() <= now - _parse_time(e["time"]) <= SALT_REFILL_SAME
            for e in self.salt_refill_log
        ):
            return
        self._insert_salt_refill(
            {"time": now.isoformat(timespec="minutes"), "detected": True}
        )
        self.hass.async_create_task(self._async_save_salt_refills())

    async def async_add_salt_refill(
        self, when: datetime | None = None, amount_kg: float | None = None
    ) -> None:
        """Remember a refill entered by hand.

        If the salt warning going away already recorded it, the amount is
        added to that entry instead of counting the refill twice.
        """
        now = dt_util.now()
        when = dt_util.as_local(when) if when else now
        if when > now + timedelta(minutes=1):
            raise ServiceValidationError("The refill cannot be in the future")
        detected = next(
            (
                e
                for e in reversed(self.salt_refill_log)
                if e.get("detected")
                and "kg" not in e
                and timedelta(days=-1)
                <= _parse_time(e["time"]) - when
                <= SALT_REFILL_SAME
            ),
            None,
        )
        if detected is not None:
            if amount_kg is not None:
                detected["kg"] = round(amount_kg, 2)
        else:
            entry: dict[str, Any] = {
                "time": when.isoformat(timespec="minutes"),
                "detected": False,
            }
            if amount_kg is not None:
                entry["kg"] = round(amount_kg, 2)
            self._insert_salt_refill(entry)
        await self._async_save_salt_refills()

    async def async_remove_salt_refill(self, when: datetime) -> None:
        """Remove what was entered by hand for the refill at this time.

        A detected refill stays and only loses its amount.
        """
        wanted = dt_util.as_local(when).replace(second=0, microsecond=0)
        entry = next(
            (
                e
                for e in self.salt_refill_log
                if _parse_time(e["time"]).replace(second=0, microsecond=0) == wanted
                and (not e.get("detected") or "kg" in e)
            ),
            None,
        )
        if entry is None:
            raise ServiceValidationError("There is no refill entered at this time")
        if entry.get("detected"):
            del entry["kg"]
        else:
            self.salt_refill_log.remove(entry)
        await self._async_save_salt_refills()

    async def async_load_water_meter(self) -> None:
        """Load the stored water meter adjustments."""
        stored = await self._meter_store.async_load() or {}
        try:
            self.meter_offset_l = float(stored["offset_l"])
        except (KeyError, TypeError, ValueError):
            self.meter_offset_l = None
        log = stored.get("adjustments")
        self.meter_adjustments = (
            [a for a in log if isinstance(a, dict)] if isinstance(log, list) else []
        )

    def water_meter_reading(self) -> float | None:
        """Return the water meter reading in m³ (calculated plus offset).

        None until the meter was adjusted once or while the calculated
        consumption is not known.
        """
        if self.meter_offset_l is None or self.calculated_water_l is None:
            return None
        return round((self.calculated_water_l + self.meter_offset_l) / 1000, 3)

    async def async_adjust_water_meter(self, value_m3: float) -> None:
        """Set the water meter to the reading of the real meter (in m³).

        The calculated consumption stays untouched. Only the difference is
        remembered, together with a log entry of what was shown before.
        """
        calculated = self.calculated_water_l
        if calculated is None:
            raise ServiceValidationError(
                "The calculated water consumption is not known yet"
            )
        shown = self.water_meter_reading()
        previous = self.meter_adjustments[0] if self.meter_adjustments else None
        entry: dict[str, Any] = {
            "time": dt_util.now().isoformat(timespec="minutes"),
            "entered_m3": round(value_m3, 3),
            "calculated_m3": round(calculated / 1000, 3),
        }
        if shown is not None:
            entry["shown_m3"] = shown
            entry["deviation_m3"] = round(value_m3 - shown, 3)
            if previous and previous.get("calculated_m3") is not None:
                consumed = calculated / 1000 - float(previous["calculated_m3"])
                entry["consumed_m3"] = round(consumed, 3)
                if consumed > 0:
                    entry["deviation_percent"] = round(
                        (value_m3 - shown) / consumed * 100, 1
                    )
        self.meter_offset_l = value_m3 * 1000 - calculated
        self.meter_adjustments.insert(0, entry)
        del self.meter_adjustments[WATER_METER_HISTORY_SIZE:]
        await self._meter_store.async_save(
            {"offset_l": self.meter_offset_l, "adjustments": self.meter_adjustments}
        )
        self.async_update_listeners()

    async def async_set_service_date(self, kind: str, value: date) -> None:
        """Store the date of the last maintenance or inspection."""
        self.service_dates[kind] = value
        await self._service_store.async_save(
            {k: v.isoformat() if v else None for k, v in self.service_dates.items()}
        )
        self.async_update_listeners()

    def last_service_date(self, kind: str) -> date | None:
        """Return the last service date, the start-up date as fallback."""
        if self.service_dates.get(kind) is not None:
            return self.service_dates[kind]
        startup = ((self.data or {}).get("_info") or {}).get("startUp")
        try:
            return datetime.strptime(str(startup)[:10], "%Y.%m.%d").date()
        except ValueError:
            return None

    def next_service_date(self, kind: str) -> date | None:
        """Return last service date plus the configured interval."""
        key = "pmaintint" if kind == "maintenance" else "pinspect"
        interval = ((self.data or {}).get("_parameters") or {}).get(key)
        last = self.last_service_date(kind)
        if last is None or not isinstance(interval, (int, float)) or interval <= 0:
            return None
        return last + timedelta(days=int(interval))
