from datetime import datetime, timezone

from app import case_holds, hold_workflows, models
from test_named_holds_and_case_lifecycle import db_session, create_user, create_case, create_hold


def test_template_pending_is_local_to_new_hold_and_assignment_is_idempotent(monkeypatch, db_session):
    monkeypatch.setattr(case_holds, "configured_hold_catalog", lambda **kw: [
        ("box", "holds_box", "Box"), ("email", "holds_email", "Email"), ("custom", None, "Custom")])
    monkeypatch.setattr(case_holds, "template_by_name", lambda name: {"sources": ["box", "custom"]} if name else None)
    matter = create_case(db_session)
    custodian = models.Custodian(case_id=matter.id, name="Person", email="test@example.edu",
        holds_box=True, holds_email_pending=True, ntp_status="acknowledged",
        ntp_sent_at=datetime.now(timezone.utc), ntp_acknowledged_at=datetime.now(timezone.utc))
    db_session.add(custodian)
    db_session.flush()
    first = create_hold(db_session, matter, name="First", custodians=[custodian])
    first_member = db_session.query(models.HoldCustodian).filter_by(hold_id=first.id).one()
    hold_workflows.set_membership_preservation_status(db_session, first_member, "box", "active")
    hold_workflows.set_membership_ntp_status(db_session, first_member, "acknowledged")
    second = create_hold(db_session, matter, name="Second")
    second.preservation_template_name = "Standard"
    db_session.flush()
    case_holds.assign_custodians_to_hold(db_session, case_id=matter.id, hold_id=second.id, custodian_ids=[custodian.id])
    db_session.commit()
    member = db_session.query(models.HoldCustodian).filter_by(hold_id=second.id).one()
    assert {row.source_key: row.status for row in member.preservation_sources} == {"box": "pending", "email": "not_started", "custom": "pending"}
    assert member.ntp_status == "not sent"
    assert member.ntp_sent_at is None and member.ntp_acknowledged_at is None
    hold_workflows.set_membership_preservation_status(db_session, member, "box", "released")
    db_session.commit()
    case_holds.assign_custodians_to_hold(db_session, case_id=matter.id, hold_id=second.id, custodian_ids=[custodian.id])
    db_session.commit()
    db_session.refresh(member)
    assert next(row for row in member.preservation_sources if row.source_key == "box").status == "released"
    assert next(row for row in first_member.preservation_sources if row.source_key == "box").status == "active"
    assert first_member.ntp_status == "acknowledged"


def test_applying_plan_to_existing_hold_only_queues_untouched_sources(monkeypatch, db_session):
    monkeypatch.setattr(case_holds, "configured_hold_catalog", lambda **kw: [("box", "holds_box", "Box"), ("email", "holds_email", "Email")])
    monkeypatch.setattr(case_holds, "template_by_name", lambda name: {"sources": ["box", "email"]} if name else None)
    admin = create_user(db_session)
    matter = create_case(db_session)
    custodian = models.Custodian(case_id=matter.id, name="Person")
    db_session.add(custodian)
    db_session.flush()
    hold = create_hold(db_session, matter, custodians=[custodian])
    member = db_session.query(models.HoldCustodian).filter_by(hold_id=hold.id).one()
    hold_workflows.set_membership_preservation_status(db_session, member, "box", "active")
    db_session.commit()
    result = case_holds.update_case_hold(matter.id, hold.id, case_holds.CaseHoldUpdate(preservation_template_name="Standard"), db=db_session, user=admin)
    statuses = {row["source_key"]: row["status"] for row in result["custodians"][0]["preservation_sources"]}
    assert statuses == {"box": "active", "email": "pending"}


def test_aggregate_legacy_writes_do_not_overwrite_independent_holds(monkeypatch, db_session):
    monkeypatch.setattr(case_holds, "configured_hold_catalog", lambda **kw: [("box", "holds_box", "Box")])
    monkeypatch.setattr(hold_workflows, "configured_hold_catalog", lambda **kw: [("box", "holds_box", "Box")])
    matter = create_case(db_session)
    custodian = models.Custodian(case_id=matter.id, name="Person")
    db_session.add(custodian)
    db_session.flush()
    first = create_hold(db_session, matter, name="First", custodians=[custodian])
    second = create_hold(db_session, matter, name="Second", custodians=[custodian])
    db_session.commit()
    memberships = db_session.query(models.HoldCustodian).order_by(models.HoldCustodian.id).all()
    hold_workflows.set_membership_preservation_status(db_session, memberships[0], "box", "active")
    hold_workflows.set_membership_preservation_status(db_session, memberships[1], "box", "pending")
    custodian.holds_box = True
    custodian.holds_box_pending = False
    custodian.ntp_status = "acknowledged"
    hold_workflows.sync_legacy_custodian_to_default_hold(db_session, custodian, changed_fields={"holds_box", "ntp_status"})
    db_session.commit()
    assert [member.preservation_sources[0].status for member in memberships] == ["active", "pending"]
    assert [member.ntp_status for member in memberships] == ["not sent", "not sent"]


def test_deleted_hold_stays_deleted_and_removal_returns_success(db_session):
    admin = create_user(db_session)
    matter = create_case(db_session)
    custodian = models.Custodian(case_id=matter.id, name="Person")
    db_session.add(custodian)
    db_session.flush()
    deleted = create_hold(db_session, matter, name="Delete me", custodians=[custodian])
    remaining = create_hold(db_session, matter, name="Keep me")
    db_session.commit()
    removed = case_holds.remove_hold_custodian(matter.id, deleted.id, custodian.id, db=db_session, user=admin)
    assert removed == {"ok": True}
    deleted_id = deleted.id
    db_session.expire_all()
    assert case_holds.delete_case_hold(matter.id, deleted_id, db=db_session, user=admin) == {"ok": True}
    db_session.expire_all()
    for _ in range(2):
        result = case_holds.list_case_holds(matter.id, db=db_session, user=admin)
        assert [hold["id"] for hold in result["holds"]] == [remaining.id]
        assert result["totals"]["holds"] == 1
    assert db_session.get(models.CaseHold, deleted_id) is None
