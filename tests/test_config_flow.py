"""The dialogs: login, choice of the softener, settings."""

from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

from homeassistant.config_entries import ConfigEntryState
import pytest

from .conftest import DEVICE_ID, DOMAIN, FIXTURE, FakeCloud

BASE = f"custom_components.{DOMAIN}"
LOGIN = {"username": "u", "password": "p"}


def device(name="Cellar", key=DEVICE_ID):
    return SimpleNamespace(id=key, name=name, series="softliQ.SE", serial_number="1")


@pytest.fixture
def account():
    """A Grünbeck account with one softener; change it in the test."""
    api = MagicMock()
    api.login = AsyncMock(return_value=True)
    api.close = AsyncMock()
    api.get_devices = AsyncMock(return_value=[device()])
    api._get_web_access_token = AsyncMock(return_value="token")
    api.session = FakeCloud(FIXTURE)
    with (
        patch(f"{BASE}.PyGruenbeckCloud", return_value=api),
        patch(f"{BASE}.config_flow.PyGruenbeckCloud", return_value=api) as made,
    ):
        api.made = made
        yield api


async def start(hass):
    return await hass.config_entries.flow.async_init(DOMAIN, context={"source": "user"})


async def login(hass):
    result = await start(hass)
    return await hass.config_entries.flow.async_configure(result["flow_id"], LOGIN)


async def test_setup(hass, account):
    """Login, choose, done."""
    result = await start(hass)
    assert (result["type"], result["step_id"], result["errors"]) == ("form", "user", {})
    account.get_devices.return_value = [device(), device("Attic", "softliQ.SE/B")]
    flow = hass.config_entries.flow
    result = await flow.async_configure(result["flow_id"], LOGIN)
    assert result["step_id"] == "device"
    account.close.assert_awaited()
    (field, choice), = result["data_schema"].schema.items()
    assert field.default() == DEVICE_ID
    assert choice.container == {
        DEVICE_ID: f"Cellar (softliQ.SE - {DEVICE_ID})",
        "softliQ.SE/B": "Attic (softliQ.SE - softliQ.SE/B)",
    }
    result = await flow.async_configure(result["flow_id"], {"device_id": DEVICE_ID})
    await hass.async_block_till_done()
    assert (result["type"], result["title"]) == ("create_entry", "Cellar")
    assert result["data"] == {**LOGIN, "device_id": DEVICE_ID}
    assert result["options"] == {"scan_interval": 10}
    assert result["result"].unique_id == DEVICE_ID

    # The same softener again
    result = await login(hass)
    result = await flow.async_configure(result["flow_id"], {"device_id": DEVICE_ID})
    assert (result["type"], result["reason"]) == ("abort", "already_configured")


@pytest.mark.parametrize(
    ("change", "error"),
    [
        ({"login.return_value": False}, "invalid_auth"),
        ({"login.side_effect": RuntimeError}, "cannot_connect"),
        ({"get_devices.return_value": []}, "no_devices"),
        ({"get_devices.side_effect": RuntimeError}, "cannot_connect"),
    ],
)
async def test_login_errors(hass, account, change, error):
    """The dialog stays open with the reason, the connection is closed."""
    account.configure_mock(**change)
    result = await login(hass)
    assert (result["type"], result["step_id"]) == ("form", "user")
    assert result["errors"] == {"base": error}
    account.close.assert_awaited_once()


async def test_settings(hass, account, setup_integration):
    """Interval and password; a new password is tried first."""
    entry = await setup_integration()
    flow = hass.config_entries.options

    async def save(**values):
        result = await flow.async_init(entry.entry_id)
        assert (result["type"], result["step_id"]) == ("form", "settings")
        return await flow.async_configure(result["flow_id"], values)

    # Unchanged password: no login
    result = await save(scan_interval=20, password="pass")
    await hass.async_block_till_done()
    assert result["type"] == "create_entry"
    assert entry.options == {"scan_interval": 20}
    account.made.assert_not_called()

    for change, error in (
        ({"return_value": False}, "invalid_auth"),
        ({"side_effect": RuntimeError}, "cannot_connect"),
    ):
        account.login = AsyncMock(**change)
        result = await save(scan_interval=30, password="new")
        assert result["errors"] == {"base": error}
        assert entry.data["password"] == "pass"

    account.login = AsyncMock(return_value=True)
    result = await save(scan_interval=30, password="new")
    await hass.async_block_till_done()
    assert result["type"] == "create_entry"
    account.made.assert_called_with("user", "new")
    assert entry.data == {"username": "user", "password": "new", "device_id": DEVICE_ID}
    assert entry.options == {"scan_interval": 30}


async def test_password_fields_are_hidden(hass, account, setup_integration):
    entry = await setup_integration()
    forms = [
        await start(hass),
        await hass.config_entries.options.async_init(entry.entry_id),
        await entry.start_reauth_flow(hass),
    ]
    for form in forms:
        assert form["data_schema"].schema["password"].config["type"] == "password"


@pytest.mark.parametrize("running", [True, False])
@pytest.mark.parametrize("way", ["reauth", "settings"])
async def test_new_password(hass, account, setup_integration, running, way):
    """Asked for or entered under Configure, the integration starts again."""
    entry = await setup_integration()
    flow = hass.config_entries.flow
    if running:
        await entry.start_reauth_flow(hass)
    else:
        account.login.return_value = False
        await hass.config_entries.async_reload(entry.entry_id)
        await hass.async_block_till_done()
        assert entry.state is ConfigEntryState.SETUP_ERROR
    (question,) = flow.async_progress()
    assert question["step_id"] == "reauth_confirm"

    account.login = AsyncMock(return_value=False)
    result = await flow.async_configure(question["flow_id"], {"password": "bad"})
    assert result["errors"] == {"base": "invalid_auth"}
    assert result["description_placeholders"]["username"] == "user"
    assert entry.data["password"] == "pass"

    account.login = AsyncMock(return_value=True)
    with patch.object(
        hass.config_entries, "async_reload", wraps=hass.config_entries.async_reload
    ) as reload:
        if way == "reauth":
            result = await flow.async_configure(question["flow_id"], {"password": "new"})
            assert (result["type"], result["reason"]) == ("abort", "reauth_successful")
        else:
            result = await hass.config_entries.options.async_init(entry.entry_id)
            result = await hass.config_entries.options.async_configure(
                result["flow_id"], {"password": "new", "scan_interval": 25}
            )
            assert result["type"] == "create_entry"
        await hass.async_block_till_done()
    reload.assert_called_once()
    assert not flow.async_progress()
    assert entry.state is ConfigEntryState.LOADED
    assert entry.data == {"username": "user", "password": "new", "device_id": DEVICE_ID}
    if way == "settings":
        coordinator = hass.data[DOMAIN][entry.entry_id]
        assert coordinator.update_interval.total_seconds() == 25 * 60


async def test_the_same_password_again(hass, account, setup_integration):
    """Rejected by mistake: the old password works and polling goes on."""
    entry = await setup_integration()
    question = await entry.start_reauth_flow(hass)
    before = hass.data[DOMAIN][entry.entry_id]
    result = await hass.config_entries.flow.async_configure(
        question["flow_id"], {"password": "pass"}
    )
    await hass.async_block_till_done()
    assert result["reason"] == "reauth_successful"
    assert hass.data[DOMAIN][entry.entry_id] is not before
