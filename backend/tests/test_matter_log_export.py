import csv
import io
from types import SimpleNamespace

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app import logs


@pytest.fixture
def client(monkeypatch):
    app = FastAPI()
    app.include_router(logs.router)
    actor = SimpleNamespace(id=1, role="analyst", is_admin=False)
    app.dependency_overrides[logs.get_current_user] = lambda: actor
    app.dependency_overrides[logs.get_db] = lambda: SimpleNamespace(get=lambda *args: object())
    monkeypatch.setattr(logs, "get_visible_case_ids", lambda *args: [7])
    return TestClient(app), actor


def test_export_includes_all_rows_and_matches_matter_and_filters(client, monkeypatch):
    http, _ = client
    captured = []
    rows = [{"id": i, "action": "hold_update", "username": "=formula", "details": {"case_id": 7, "message": 'Comma, quote " and newline\nnext'}} for i in range(251)]
    monkeypatch.setattr(logs, "_count", lambda *args, **kwargs: len(rows))
    def fetch(db, limit, offset, **filters):
        captured.append((limit, offset, filters))
        return rows
    monkeypatch.setattr(logs, "_fetch", fetch)
    response = http.get("/api/logs/matter/7/export?category=hold&action=update&actor_id=3&contains=test&ip=10.")
    assert response.status_code == 200
    parsed = list(csv.DictReader(io.StringIO(response.content.decode("utf-8-sig"))))
    assert len(parsed) == 251
    assert parsed[0]["username"] == "'=formula"
    assert 'Comma, quote' in parsed[0]["details"]
    assert captured == [(251, 0, {"scope": {"mode": "admin"}, "case_id": 7, "category": "hold", "action": "update", "actor_id": 3, "contains": "test", "ip": "10."})]
    assert response.headers["cache-control"] == "no-store"


@pytest.mark.parametrize("role,status", [("requestor", 403), ("tech", 403), ("analyst", 404)])
def test_export_rejects_forbidden_roles_and_invisible_matters(client, monkeypatch, role, status):
    http, actor = client
    actor.role = role
    monkeypatch.setattr(logs, "_fetch", lambda *a, **k: pytest.fail("Must not fetch unauthorized logs"))
    assert http.get("/api/logs/matter/8/export").status_code == status
