from datetime import datetime, timezone

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app import case_custodians, identity_review, integration_settings, models, system_settings


@pytest.fixture()
def review_settings(monkeypatch):
    settings = {
        "initial_setup_completed": True,
        "enabled_integrations": {"ai": False},
        "integration_configs": {"ai": {
            "name_email_review_enabled": True,
            "name_email_ai_enabled": True,
            "url": "https://ai.example.test/v1/chat/completions",
            "model": "test-model",
        }},
    }
    monkeypatch.setattr(integration_settings, "load_system_settings", lambda: settings)
    monkeypatch.setattr(system_settings, "load_system_settings", lambda: settings)
    monkeypatch.setenv("AI_ENABLED", "1")
    monkeypatch.setenv("AI_URL", "https://legacy-ai.example.test")
    monkeypatch.setenv("AI_MODEL", "legacy-model")
    monkeypatch.setenv("CUSTODIAN_NAME_EMAIL_REVIEW_ENABLED", "1")
    return settings


@pytest.mark.parametrize("integration_enabled, rules_enabled", [(False, True), (True, False)])
def test_disabled_review_skips_rules_and_ai(monkeypatch, review_settings, integration_enabled, rules_enabled):
    review_settings["enabled_integrations"]["ai"] = integration_enabled
    review_settings["integration_configs"]["ai"]["name_email_review_enabled"] = rules_enabled

    def unexpected_review(**kwargs):
        pytest.fail("Disabled review must not run rules or call the AI provider")

    monkeypatch.setattr(identity_review, "_rules_review", unexpected_review)
    monkeypatch.setattr(identity_review, "_ai_review", unexpected_review)
    result = identity_review.evaluate_name_email_review(name="Jack Duh", email="other.person@example.test")
    assert result.requires_review is False
    assert result.source == "disabled"


def test_enabled_review_still_flags_mismatches(review_settings):
    review_settings["enabled_integrations"]["ai"] = True
    result = identity_review.evaluate_name_email_review(
        name="Jack Duh", email="other.person@example.test", use_ai=False
    )
    assert result.requires_review is True
    assert result.source == "rules"


@pytest.mark.parametrize("integration_enabled, rules_enabled", [(False, True), (True, False)])
def test_existing_warnings_are_hidden_when_disabled_without_erasing_data(
    review_settings, integration_enabled, rules_enabled
):
    review_settings["enabled_integrations"]["ai"] = integration_enabled
    review_settings["integration_configs"]["ai"]["name_email_review_enabled"] = rules_enabled
    engine = create_engine("sqlite:///:memory:")
    models.Base.metadata.create_all(engine)
    try:
        with Session(engine) as db:
            case = models.Case(name="Review test", requestor="requestor@example.test")
            db.add(case)
            db.flush()
            checked_at = datetime.now(timezone.utc)
            custodian = models.Custodian(
                case_id=case.id, name="Jack Duh", email="other.person@example.test",
                name_email_review_required=True, name_email_review_reason="Saved mismatch",
                name_email_review_last_checked_at=checked_at,
            )
            db.add(custodian)
            db.commit()
            admin = models.User(id=1, username="admin", role="sys_admin", is_admin=True)

            rows = case_custodians.list_custodians(case.id, db=db, request=None, _user=admin)
            assert rows[0].name_email_review_required is False
            assert rows[0].name_email_review_reason is None
            assert case_custodians._custodian_read(db, custodian).name_email_review_required is False
            assert custodian.name_email_review_required is True
            assert custodian.name_email_review_reason == "Saved mismatch"
            assert not db.dirty

            review_settings["enabled_integrations"]["ai"] = True
            review_settings["integration_configs"]["ai"]["name_email_review_enabled"] = True
            restored = case_custodians._custodian_read(db, custodian)
            assert restored.name_email_review_required is True
            assert restored.name_email_review_reason == "Saved mismatch"
    finally:
        engine.dispose()
