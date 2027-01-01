"""The notification blueprint is installed, updated, and left alone if edited."""

from hashlib import sha256
from pathlib import Path
from unittest.mock import patch

import pytest

from custom_components.gruenbeck_cloud_se import blueprint
from custom_components.gruenbeck_cloud_se.const import DOMAIN


@pytest.fixture
def target(hass, hass_storage):
    path = Path(
        hass.config.path("blueprints", "automation", DOMAIN, blueprint.BLUEPRINT_FILE)
    )
    path.unlink(missing_ok=True)
    yield path
    path.unlink(missing_ok=True)


async def test_install_and_update(hass, target, tmp_path):
    await blueprint.async_install_blueprint(hass)
    first = target.read_text()
    assert "Grünbeck softener notifications" in first

    newer = tmp_path / "newer.yaml"
    newer.write_text(first + "# newer")
    with patch.object(blueprint, "SOURCE", newer):
        # Known from the remembered checksum, not as the first version
        with patch.object(blueprint, "FIRST_CHECKSUM", ""):
            await blueprint.async_install_blueprint(hass)
        assert target.read_text() == first + "# newer"


async def test_edited_file_is_kept(hass, target, tmp_path):
    await blueprint.async_install_blueprint(hass)
    target.write_text("my own")
    newer = tmp_path / "newer.yaml"
    newer.write_text("newer")
    await blueprint.async_install_blueprint(hass)
    with patch.object(blueprint, "SOURCE", newer):
        await blueprint.async_install_blueprint(hass)
        assert target.read_text() == "my own"
        # Deleted: the shipped version comes back
        target.unlink()
        await blueprint.async_install_blueprint(hass)
        assert target.read_text() == "newer"


async def test_edited_before_checksums_were_remembered(hass, target):
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text("my own")
    await blueprint.async_install_blueprint(hass)
    assert target.read_text() == "my own"


async def test_file_of_an_older_version_is_updated(hass, target):
    """Versions up to 0.9.0 installed the file without remembering it."""
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text("old")
    with patch.object(blueprint, "FIRST_CHECKSUM", sha256(b"old").hexdigest()):
        await blueprint.async_install_blueprint(hass)
    assert target.read_text().startswith("blueprint:")
