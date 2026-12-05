from datetime import datetime, timedelta, timezone
from html.parser import HTMLParser

import pytest
from fastapi import HTTPException

from app import (
    case_custodians, case_holds, hold_workflows, models, ntp, ntp_rendering,
    ntp_reminder_scheduler, ntp_templates, preservation_templates, system_admin, system_admin_config,
)
from test_named_holds_and_case_lifecycle import db_session, create_user, create_case, create_hold
from test_preservation_templates import catalog


def test_reminder_defaults_return_configured_values_for_requestor(monkeypatch):
    monkeypatch.setattr(ntp, "load_system_settings", lambda: {
        "initial_setup_completed": True,
        "ntp": {"reminder_interval_days": 7, "reminder_duration_days": 120},
    })
    user = models.User(role="requestor", requestor_group="legal")
    assert ntp_templates.ntp_defaults(user=user) == {
        "reminder_interval_days": 7, "reminder_duration_days": 120,
    }


def test_template_rename_updates_hold_reference_and_preserves_sent_name(db_session, monkeypatch):
    monkeypatch.setattr(ntp, "log_event", lambda *a, **k: None)
    admin = create_user(db_session)
    case = create_case(db_session)
    custodian = models.Custodian(case_id=case.id, name="Test Person", email="test@example.edu")
    db_session.add(custodian)
    db_session.flush()
    ntp_templates.create_ntp_template(ntp.TemplatePayload(name="Original", subject="Notice", body="Preserve records"), db_session, admin)
    template = db_session.query(models.NTPTemplate).one()
    assert "{{ack_link}}" not in template.body
    hold = create_hold(db_session, case, custodians=[custodian])
    hold.ntp_template_name = template.name
    member = db_session.query(models.HoldCustodian).filter_by(hold_id=hold.id).one()
    hold_workflows.set_membership_ntp_status(db_session, member, "sent", template_name=template.name)
    db_session.commit()
    ntp_templates.update_ntp_template(template.id, ntp.TemplatePayload(name="Renamed", subject="Notice", body="New wording"), db_session, None, admin)
    assert hold.ntp_template_name == "Renamed"
    assert member.ntp_template_name == "Original"
    assert "{{ack_link}}" not in template.body
    with pytest.raises(HTTPException) as exc:
        ntp_templates.delete_ntp_template(template.id, db_session, admin)
    assert exc.value.status_code == 409
    case_holds.update_case_hold(case.id, hold.id, case_holds.CaseHoldUpdate(ntp_template_name=None), db=db_session, user=admin)
    ntp_templates.delete_ntp_template(template.id, db_session, admin)
    assert db_session.query(models.NTPTemplate).count() == 0
    assert member.ntp_template_name == "Original"


def test_required_archive_cannot_be_saved_without_an_address(monkeypatch):
    admin = models.User(role="sys_admin", is_admin=True)
    monkeypatch.setattr(system_admin, "save_system_settings", lambda *_: pytest.fail("Invalid settings were saved"))
    with pytest.raises(HTTPException) as exc:
        system_admin.sys_update_ntp(system_admin_config.NTPConfigPayload(archive_copy_required=True), actor=admin, request=None, db=None)
    assert exc.value.status_code == 422


def test_required_archive_blocks_sending_before_generating_tokens(db_session, monkeypatch):
    admin = create_user(db_session)
    case = create_case(db_session)
    custodian = models.Custodian(case_id=case.id, name="Test Person", email="test@example.edu")
    template = models.NTPTemplate(name="Notice", subject="Notice", body="Preserve records")
    db_session.add_all([custodian, template])
    db_session.flush()
    hold = create_hold(db_session, case, custodians=[custodian])
    db_session.commit()
    monkeypatch.setattr(ntp, "mail_provider_ready", lambda: True)
    monkeypatch.setattr(ntp, "ntp_archive_copy_required", lambda: True)
    monkeypatch.setattr(ntp, "_required_ntp_archive_bcc", lambda: "")
    monkeypatch.setattr(ntp, "send_email", lambda **kw: pytest.fail("Unexpected email"))
    with pytest.raises(HTTPException) as exc:
        ntp.send_ntp_notices(case.id, ntp.SendNTPPayload(template_id=template.id, case_hold_id=hold.id, custodian_ids=[custodian.id]), db=db_session, user=admin)
    assert exc.value.status_code == 422
    assert db_session.query(models.NTPTargetToken).count() == 0


class Links(HTMLParser):
    def __init__(self):
        super().__init__()
        self.hrefs = []
    def handle_starttag(self, tag, attrs):
        if tag == "a":
            self.hrefs.append(dict(attrs).get("href"))


@pytest.mark.parametrize("body", ["<p>{{ack_link}}</p>", "<p>{{ack_link_url}}</p>"])
def test_explicit_ack_link_works_in_both_formats(body):
    url = "https://d1.example.edu/api/ntp/ack/test-token"
    text, html = ntp_rendering._render_bodies(body, {
        "ack_link": url, "ack_link_url": url, "ack_link_text": "https://d1.example.edu/ntp/ack",
    })
    links = Links()
    links.feed(html)
    assert links.hrefs.count(url) == 1
    assert url in text


@pytest.mark.parametrize("body", ["<p>Preserve records</p>", "<p>{{ack_link_text}}</p>"])
def test_notice_without_explicit_ack_link_respects_template(body):
    url = "https://d1.example.edu/api/ntp/ack/test-token"
    text, html = ntp_rendering._render_bodies(body, {
        "ack_link": url, "ack_link_url": url, "ack_link_text": "https://d1.example.edu/ntp/ack",
    })
    links = Links()
    links.feed(html)
    assert url not in links.hrefs
    assert url not in text
    assert url not in html


def test_aggregate_status_tracks_all_active_hold_obligations(db_session):
    admin = create_user(db_session)
    case = create_case(db_session)
    custodian = models.Custodian(case_id=case.id, name="Test Person")
    db_session.add(custodian)
    db_session.flush()
    first = create_hold(db_session, case, name="First", custodians=[custodian])
    members = db_session.query(models.HoldCustodian).filter_by(hold_id=first.id).one()
    hold_workflows.set_membership_ntp_status(db_session, members, "acknowledged")
    second = create_hold(db_session, case, name="Second", custodians=[custodian])
    pending = db_session.query(models.HoldCustodian).filter_by(hold_id=second.id).one()
    assert custodian.ntp_status == "not sent"
    hold_workflows.set_membership_ntp_status(db_session, pending, "sent")
    assert custodian.ntp_status == "sent"
    # Existing deployments may still have an old stored ACK aggregate.
    custodian.ntp_status = "acknowledged"
    row = case_custodians._custodian_read(db_session, custodian)
    assert row.ntp_status == "sent"
    assert row.ntp_acknowledged_at is None
    assert members.ntp_status == "acknowledged"
    case_holds.update_case_hold(case.id, second.id, case_holds.CaseHoldUpdate(status="closed"), db=db_session, user=admin)
    assert custodian.ntp_status == "acknowledged"
    case_holds.update_case_hold(case.id, second.id, case_holds.CaseHoldUpdate(status="active"), db=db_session, user=admin)
    assert custodian.ntp_status == "sent"
    hold_workflows.set_membership_ntp_status(db_session, pending, "acknowledged")
    assert custodian.ntp_status == "acknowledged"


def test_delete_unused_preservation_template_but_protect_assigned(catalog, db_session):
    admin = create_user(db_session)
    case = create_case(db_session)
    template = preservation_templates.create_template(
        preservation_templates.PreservationTemplateInput(name="Plan", sources=["email"]), None, db_session, admin)
    hold = case_holds.create_case_hold(case.id, case_holds.CaseHoldCreate(preservation_template_name="Plan"), db=db_session, user=admin)
    with pytest.raises(HTTPException) as exc:
        preservation_templates.delete_template(template["id"], None, db_session, admin)
    assert exc.value.status_code == 409
    case_holds.update_case_hold(case.id, hold["id"], case_holds.CaseHoldUpdate(preservation_template_name=None), db=db_session, user=admin)
    assert preservation_templates.delete_template(template["id"], None, db_session, admin) == {"ok": True}
    assert preservation_templates.template_by_name("Plan") is None

def test_required_archive_blocks_scheduler_before_generating_tokens(db_session, monkeypatch):
    from types import SimpleNamespace

    now = datetime.now(timezone.utc)
    reminder = SimpleNamespace(
        status="active", stop_after=now + timedelta(days=1),
        custodian=SimpleNamespace(email="test@example.edu", ntp_status="sent"),
        case=SimpleNamespace(id=1), template=SimpleNamespace(id=1),
        hold_custodian=None, send_count=0,
    )
    monkeypatch.setattr(ntp, "ntp_archive_copy_required", lambda: True)
    monkeypatch.setattr(ntp, "_required_ntp_archive_bcc", lambda: "")
    monkeypatch.setattr(ntp, "_create_ntp_token", lambda *a, **k: pytest.fail("Unexpected token generation"))
    monkeypatch.setattr(ntp_reminder_scheduler, "send_email", lambda **kw: pytest.fail("Unexpected email"))
    ntp_reminder_scheduler._handle_reminder_send(db_session, reminder, "https://d1.example.edu", now)
    assert reminder.status == "active"
    assert reminder.send_count == 0


def test_hold_cannot_be_assigned_a_deleted_ntp_template(db_session):
    admin = create_user(db_session)
    case = create_case(db_session)
    with pytest.raises(HTTPException) as exc:
        case_holds.create_case_hold(case.id, case_holds.CaseHoldCreate(ntp_template_name="Missing"), db=db_session, user=admin)
    assert exc.value.status_code == 422
