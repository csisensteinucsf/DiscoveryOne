from types import SimpleNamespace

import pytest
from fastapi import HTTPException

from app import models, preservation_templates as templates, system_settings
from test_named_holds_and_case_lifecycle import db_session, create_case, create_hold, create_user


@pytest.fixture
def catalog(monkeypatch, tmp_path):
    monkeypatch.setattr(system_settings, "SETTINGS_PATH", tmp_path / "settings.json")
    monkeypatch.setattr(templates, "log_event", lambda *a, **k: None)
    monkeypatch.setattr(templates, "preservation_sources", lambda **kw: [{"key": "email"}, {"key": "box"}])


def test_template_create_edit_persistence_and_hold_assignment(catalog, db_session):
    from app import case_holds
    actor = create_user(db_session)
    matter = create_case(db_session)
    payload = templates.PreservationTemplateInput(name="Standard", sources=["email", "box"], description="Preserve both")
    created = templates._save(payload, None, db_session, actor, None)
    hold = case_holds.create_case_hold(matter.id, case_holds.CaseHoldCreate(preservation_template_name="Standard"), db=db_session, user=actor)
    assert hold["preservation_plan"]["sources"] == ["box", "email"]
    assert hold["custodian_count"] == 0
    updated = templates._save(templates.PreservationTemplateInput(name="Standard", sources=["box"]), created["id"], db_session, actor, None)
    assert templates.template_by_name("Standard")["sources"] == ["box"]
    assert updated["id"] == created["id"]
    with pytest.raises(HTTPException) as error:
        templates._save(templates.PreservationTemplateInput(name="Renamed", sources=["box"]), created["id"], db_session, actor, None)
    assert error.value.status_code == 409
    assert templates.template_by_name("Standard") is not None


def test_template_permissions_validation_and_duplicates(catalog, db_session):
    payload = templates.PreservationTemplateInput(name="Standard", sources=["email"])
    with pytest.raises(HTTPException) as error:
        templates._save(payload, None, db_session, SimpleNamespace(role="analyst", is_admin=False), None)
    assert error.value.status_code == 403
    admin = create_user(db_session)
    templates._save(payload, None, db_session, admin, None)
    for invalid, status in [(templates.PreservationTemplateInput(name="standard", sources=["email"]), 409), (templates.PreservationTemplateInput(name="Bad", sources=["unknown"]), 422)]:
        with pytest.raises(HTTPException) as error:
            templates._save(invalid, None, db_session, admin, None)
        assert error.value.status_code == status
