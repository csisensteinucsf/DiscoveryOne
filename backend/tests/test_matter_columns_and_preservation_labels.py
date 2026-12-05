from app import auth, case_holds, models, system_admin_config
from test_named_holds_and_case_lifecycle import db_session, create_user, create_case, create_hold


def test_matter_type_column_preference_can_be_enabled_and_removed(db_session, monkeypatch):
    monkeypatch.setattr(auth, "log_event", lambda *args, **kwargs: None)
    user = create_user(db_session)
    auth.update_preferences({"cases_visible_columns": ["matter_number", "matter_type"]}, user=user, db=db_session)
    assert user.ui_preferences["cases"]["visible_columns"] == ["matter_number", "matter_type"]
    auth.update_preferences({"cases_visible_columns": ["matter_number"]}, user=user, db=db_session)
    assert user.ui_preferences["cases"]["visible_columns"] == ["matter_number"]
    assert user.ui_preferences["cases"]["matter_type_column_initialized"] is True


def test_persisted_email_labels_display_as_email_without_changing_hold_status(db_session, monkeypatch):
    monkeypatch.setattr(case_holds, "configured_hold_catalog", lambda **kw: [
        ("email", "holds_email", "Email (O365/Google)"),
    ])
    user = create_user(db_session)
    case = create_case(db_session)
    custodian = models.Custodian(case_id=case.id, name="Person")
    db_session.add(custodian)
    db_session.flush()
    hold = create_hold(db_session, case, custodians=[custodian])
    db_session.commit()
    stored = db_session.query(models.HoldPreservationSource).one()
    assert stored.source_label == "Email (O365/Google)"
    result = case_holds.list_case_holds(case.id, db=db_session, user=user)
    record = next(item for item in result["holds"] if item["id"] == hold.id)
    assert record["source_totals"][0]["source_label"] == "Email"
    assert record["custodians"][0]["preservation_sources"][0]["source_label"] == "Email"
    assert record["custodians"][0]["preservation_sources"][0]["status"] == "not_started"
    assert stored.source_label == "Email (O365/Google)"

    normalized = system_admin_config.normalize_preservation_sources([
        {"key": "email", "label": "Email (O365/Google)", "enabled": False},
    ])
    email = next(item for item in normalized if item["key"] == "email")
    assert email["label"] == "Email"
    assert email["enabled"] is False
