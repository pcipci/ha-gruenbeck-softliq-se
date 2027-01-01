"""Install the notification blueprint shipped with the integration.

Home Assistant only lists blueprints from /config/blueprints, so the file is
copied there at startup. The checksum of what was installed is remembered: a
newer shipped version replaces only a file nobody has edited. Automations made
from the blueprint keep their inputs because new versions only add inputs with
defaults.
"""

from __future__ import annotations

from hashlib import sha256
from pathlib import Path

from homeassistant.core import HomeAssistant
from homeassistant.helpers.storage import Store

from .const import DOMAIN, LOGGER

BLUEPRINT_FILE = "gruenbeck_softener_notifications.yaml"
SOURCE = Path(__file__).parent / "blueprints" / BLUEPRINT_FILE

# The file of versions 0.3.0 to 0.9.0, which did not remember a checksum
FIRST_CHECKSUM = "38d69707ae87091e0b80e13e4f72a214776b97228c6c5cc36073775296bdb8d2"


def _install(target: Path, installed: str | None) -> tuple[bool, str | None]:
    """Copy the blueprint if it is missing or an unedited older version.

    installed is the checksum of the version installed last. Returns whether
    the file was written, and the checksum to remember.
    """
    data = SOURCE.read_bytes()
    shipped = sha256(data).hexdigest()
    if target.exists():
        present = sha256(target.read_bytes()).hexdigest()
        if present == shipped:
            return False, shipped
        if present not in (installed, FIRST_CHECKSUM):
            LOGGER.debug("The blueprint %s was edited and is kept", target)
            return False, installed
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(data)
    return True, shipped


async def async_install_blueprint(hass: HomeAssistant) -> None:
    """Make the notification blueprint available in Home Assistant."""
    target = Path(hass.config.path("blueprints", "automation", DOMAIN, BLUEPRINT_FILE))
    store: Store = Store(hass, 1, f"{DOMAIN}_blueprint")
    installed = (await store.async_load() or {}).get("sha256")
    try:
        written, checksum = await hass.async_add_executor_job(
            _install, target, installed
        )
    except OSError as err:
        LOGGER.warning("Could not install the notification blueprint: %s", err)
        return
    if checksum != installed:
        await store.async_save({"sha256": checksum})
    if not written:
        return
    LOGGER.info("Installed the notification blueprint at %s", target)
    try:
        from homeassistant.components.automation.helpers import async_get_blueprints

        await async_get_blueprints(hass).async_reset_cache()
    except Exception:  # noqa: BLE001 - listed after the next reload anyway
        LOGGER.debug("Blueprint cache not reset", exc_info=True)
