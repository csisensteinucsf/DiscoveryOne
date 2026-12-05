import json

import pytest
from fastapi import HTTPException

from app import case_consents, docusign_client, esignature_provider, integration_settings, models, system_admin_config
from test_named_holds_and_case_lifecycle import db_session, create_case, create_user


def configure(monkeypatch, *, enabled=True, provider="docusign", missing=None):
    config = {
        "base_url": "https://demo.docusign.net/restapi",
        "account_id": "private-account-id",
        "template_id": "template-id",
        "integration_key": "integration-key",
        "user_id": "user-id",
        "private_key": "private-signing-key",
    }
    if missing:
        config.pop(missing)
    settings = {
        "initial_setup_completed": True,
        "enabled_integrations": {"docusign": enabled},
        "integrations": {"esign_provider": provider},
        "integration_configs": {"docusign": config},
    }
    monkeypatch.setattr(integration_settings, "load_system_settings", lambda: settings)
    monkeypatch.setattr(system_admin_config, "load_integration_settings", lambda: {
        "esign_provider": provider, "enabled_integrations": {"docusign": enabled},
    })
    return settings


@pytest.mark.parametrize("missing", ["base_url", "account_id", "template_id", "integration_key", "user_id", "private_key"])
def test_incomplete_consent_integration_is_unavailable_and_cannot_send(monkeypatch, missing):
    configure(monkeypatch, missing=missing)
    monkeypatch.setattr(docusign_client, "send_consent_envelope", lambda **kw: pytest.fail("No provider request should be made"))
    assert esignature_provider.esignature_ready() is False
    assert system_admin_config.public_integration_config_summary()["capabilities"]["send_consent"] is False
    with pytest.raises(esignature_provider.ESignatureProviderError, match="enabled and fully configured"):
        esignature_provider.send_consent_request(custodian_name="Person", custodian_email="person@example.edu")


def test_disabled_selected_provider_cannot_send_or_resend_even_with_credentials(monkeypatch):
    configure(monkeypatch, enabled=False)
    monkeypatch.setenv("DOCUSIGN_ENABLED", "true")
    monkeypatch.setattr(docusign_client, "send_consent_envelope", lambda **kw: pytest.fail("Unexpected provider send"))
    monkeypatch.setattr(docusign_client, "resend_envelope", lambda *args: pytest.fail("Unexpected provider resend"))
    assert esignature_provider.esignature_ready() is False
    with pytest.raises(esignature_provider.ESignatureProviderError, match="enabled and fully configured"):
        esignature_provider.send_consent_request(custodian_name="Person", custodian_email="person@example.edu")
    with pytest.raises(esignature_provider.ESignatureProviderError, match="enabled and fully configured"):
        esignature_provider.resend_request("saved-request", provider="docusign")


@pytest.mark.parametrize("provider", ["none", "uninstalled-provider"])
def test_missing_or_uninstalled_selected_provider_is_unavailable(monkeypatch, provider):
    configure(monkeypatch, provider=provider)
    assert esignature_provider.esignature_ready() is False


def test_configured_enabled_provider_is_advertised_without_exposing_credentials(monkeypatch):
    configure(monkeypatch)
    assert esignature_provider.esignature_ready() is True
    payload = system_admin_config.public_integration_config_summary()
    assert payload["capabilities"]["send_consent"] is True
    assert "private-signing-key" not in json.dumps(payload)
    assert "private-account-id" not in json.dumps(payload)
    monkeypatch.setattr(docusign_client, "send_consent_envelope", lambda **kw: "new-request")
    assert esignature_provider.send_consent_request(custodian_name="Person", custodian_email="person@example.edu") == "new-request"


def test_direct_consent_api_call_is_blocked_when_integration_disabled(monkeypatch, db_session):
    configure(monkeypatch, enabled=False)
    monkeypatch.setattr(docusign_client, "send_consent_envelope", lambda **kw: pytest.fail("No external request should be made"))
    admin = create_user(db_session)
    matter = create_case(db_session)
    custodian = models.Custodian(case_id=matter.id, name="Person", email="person@example.edu")
    db_session.add(custodian)
    db_session.commit()
    with pytest.raises(HTTPException) as error:
        case_consents.send_consent_request_route(
            matter.id,
            payload={"record_type": "Email", "custodians": [{"custodian_id": custodian.id}]},
            db=db_session, actor=admin,
        )
    assert error.value.status_code == 502
    assert "enabled and fully configured" in error.value.detail
    assert db_session.query(models.CaseConsent).count() == 0
