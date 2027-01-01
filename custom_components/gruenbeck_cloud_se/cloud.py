"""Requests to the Grünbeck cloud for one softener.

pygruenbeck_cloud does the login and keeps the session. Everything the
integration asks for itself goes through GruenbeckCloud.request().
"""

from __future__ import annotations

from typing import Any, NamedTuple

from pygruenbeck_cloud import PyGruenbeckCloud
from pygruenbeck_cloud.exceptions import PyGruenbeckCloudResponseStatusError

from .const import API_BASE_URL, API_VERSION, LOGGER

# Asks the softener for its present values. The answer is only fresh if all
# steps are made in this order; the one with a GET has the values.
REALTIME_STEPS = (
    ("POST", "/realtime/refresh"),
    ("POST", "/realtime/enter"),
    ("GET", "/update"),
    ("POST", "/realtime/leave"),
    ("POST", "/realtime/off"),
)


class LoginRejected(Exception):
    """The cloud does not accept the e-mail or the password."""


class Answer(NamedTuple):
    """Answer of the cloud: JSON where possible, otherwise text."""

    status: int
    body: Any

    @property
    def ok(self) -> bool:
        """Return True if the request was accepted."""
        return self.status in (200, 202, 204)


class GruenbeckCloud:
    """The cloud interface of one softener."""

    def __init__(self, api: PyGruenbeckCloud, device_id: str) -> None:
        """Remember the account and the softener."""
        self._api = api
        self._url = f"{API_BASE_URL}/{device_id}"

    async def async_login(self) -> None:
        """Log in with e-mail and password."""
        if not await self._api.login():
            raise LoginRejected("The cloud rejected e-mail or password")

    async def async_token(self) -> str:
        """Return a valid access token, with an open session."""
        try:
            # Renews the login by itself when it has expired
            token = await self._api._get_web_access_token()
        except PyGruenbeckCloudResponseStatusError as err:
            # Not renewed, e.g. because the password was changed
            LOGGER.debug("Login not renewed, logging in again: %s", err)
        else:
            if self._api.session is not None and not self._api.session.closed:
                return token
        await self.async_login()
        return await self._api._get_web_access_token()

    async def async_close(self) -> None:
        """Close the session."""
        if self._api.session:
            await self._api.close()

    async def async_request(
        self, method: str, path: str, payload: dict[str, Any] | None = None
    ) -> Answer:
        """Send one request, e.g. ("GET", "/parameters")."""
        headers = {
            "Accept": "application/json",
            "Authorization": f"Bearer {await self.async_token()}",
            "User-Agent": "pygruenbeck_cloud",
        }
        async with self._api.session.request(
            method,
            f"{self._url}{path}",
            params={"api-version": API_VERSION},
            headers=headers,
            json=payload,
        ) as response:
            try:
                body = await response.json(content_type=None)
            except ValueError:
                body = await response.text()
            return Answer(response.status, body)

    async def async_get(self, path: str) -> Any:
        """Read stored data, None if there is none. Does not wake the softener."""
        try:
            answer = await self.async_request("GET", path)
        except Exception as err:  # noqa: BLE001 - the values so far are kept
            LOGGER.debug("GET %s failed: %s", path or "/", err)
            return None
        if answer.ok:
            return answer.body
        LOGGER.debug("GET %s: HTTP %s %s", path or "/", answer.status, answer.body)
        return None

    async def async_live_values(self) -> Any:
        """Let the softener send its present values and return them.

        A failed step does not stop the others, so that the softener is
        always told to stop sending again.
        """
        values = None
        # Without a login no step can work: that error is for the caller
        await self.async_token()
        for method, path in REALTIME_STEPS:
            try:
                answer = await self.async_request(
                    method, path, None if method == "GET" else {}
                )
            except Exception as err:  # noqa: BLE001
                LOGGER.warning("%s %s failed: %s", method, path, err)
                continue
            if not answer.ok:
                LOGGER.warning(
                    "%s %s: HTTP %s %s", method, path, answer.status, answer.body
                )
            elif method == "GET":
                values = answer.body
        return values
