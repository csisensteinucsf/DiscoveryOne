from copy import deepcopy

from starlette.requests import Request

from app import models, notifications, ntp, system_admin, system_admin_config


def test_saved_public_url_controls_ack_links_from_lan_and_scheduled_reminders(monkeypatch):
    store = {
        "initial_setup_completed": True,
        "deployment": {
            "app_base_url": "https://192.168.82.102:48080",
            "allowed_hosts": ["192.168.82.102"],
        },
        "ntp": {},
    }
    monkeypatch.setattr(system_admin, "load_system_settings", lambda: deepcopy(store))
    monkeypatch.setattr(system_admin, "save_system_settings", lambda data: store.update(data))
    monkeypatch.setattr(system_admin, "log_event", lambda *args, **kwargs: None)
    monkeypatch.setattr(notifications, "load_system_settings", lambda: deepcopy(store))
    monkeypatch.setattr(ntp, "load_system_settings", lambda: deepcopy(store))
    monkeypatch.setenv("APP_BASE_URL", "https://old-internal.example.edu")
    monkeypatch.setenv("NTP_ACK_AUTOMATE_URL", "https://old-bridge.example.edu/ack")
    monkeypatch.setenv("NTP_ACK_DISPLAY_URL", "https://old-internal.example.edu/ntp/ack")

    system_admin.sys_update_deployment(
        payload=system_admin_config.DeploymentPayload(
            app_base_url="https://d1.csjsecurity.com/",
            allowed_hosts=["192.168.82.102"],
        ),
        actor=models.User(id=1, username="admin", role="sys_admin", is_admin=True),
        request=None,
        db=None,
    )

    lan_request = Request({
        "type": "http", "scheme": "https", "path": "/api/ntp/send", "root_path": "",
        "query_string": b"", "headers": [(b"host", b"192.168.82.102:48080")],
        "server": ("192.168.82.102", 48080),
    })
    for base in (notifications._app_base_url(lan_request), notifications._app_base_url()):
        assert base == "https://d1.csjsecurity.com"
        assert ntp._build_ack_link(base, "test-token") == "https://d1.csjsecurity.com/api/ntp/ack/test-token"
        assert ntp._ack_display_url(base) == "https://d1.csjsecurity.com/ntp/ack"

    assert "192.168.82.102" in store["deployment"]["allowed_hosts"]


def test_external_ack_bridge_retains_its_url_when_app_public_url_changes(monkeypatch):
    settings = {
        "initial_setup_completed": True,
        "deployment": {"app_base_url": "https://d1.csjsecurity.com", "allowed_hosts": []},
        "enabled_integrations": {"ntp_ack_bridge": True},
        "integration_configs": {"ntp_ack_bridge": {
            "bridge_url": "https://ack.example.edu/ack?token={token}",
            "display_url": "https://ack.example.edu/",
        }},
        "ntp": {},
    }
    monkeypatch.setattr(notifications, "load_system_settings", lambda: deepcopy(settings))
    monkeypatch.setattr(ntp, "load_system_settings", lambda: deepcopy(settings))
    base = notifications._app_base_url()
    assert ntp._build_ack_link(base, "test-token") == "https://ack.example.edu/ack?token=test-token"
    assert ntp._ack_display_url(base) == "https://ack.example.edu/"
