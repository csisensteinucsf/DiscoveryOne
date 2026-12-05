from html.parser import HTMLParser
from types import SimpleNamespace

import pytest
from fastapi import FastAPI, Request
from fastapi.testclient import TestClient

from app import ntp
from app.middleware import CSRFMiddleware


class FormToken(HTMLParser):
    value = None

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "input" and attrs.get("name") == "_csrf_token":
            self.value = attrs.get("value")


@pytest.fixture()
def ack_app(monkeypatch):
    processed = []
    monkeypatch.setattr(ntp, "SessionLocal", lambda: SimpleNamespace(close=lambda: None))
    monkeypatch.setattr(ntp, "_find_ntp_token", lambda db, token: SimpleNamespace(used_at=None) if token == "test-token" else None)
    monkeypatch.setattr(ntp, "_ntp_token_expired", lambda row: False)
    monkeypatch.setattr(ntp, "app_display_name", lambda: "Test D1")

    def process(token):
        processed.append(token)
        return {"title": "Acknowledged", "message": "Done", "http_status": 200}

    monkeypatch.setattr(ntp, "_process_ntp_ack", process)
    app = FastAPI()
    app.add_middleware(CSRFMiddleware)

    @app.get("/api/ntp/ack/{token}")
    @app.get("/ntp/ack/{token}")
    def show(token: str, request: Request):
        return ntp.acknowledge_ntp(token, action_path=request.url.path, request=request)

    @app.post("/api/ntp/ack/{token}")
    @app.post("/ntp/ack/{token}")
    def confirm(token: str):
        return ntp.confirm_ntp_acknowledgement(token)

    @app.post("/api/cases")
    def protected():
        return {"ok": True}

    return app, processed


@pytest.mark.parametrize("prefix", ["/api/ntp/ack", "/ntp/ack"])
@pytest.mark.parametrize("logged_in", [False, True])
def test_confirmation_works_with_and_without_existing_d1_session(ack_app, prefix, logged_in):
    app, processed = ack_app
    with TestClient(app, base_url="https://d1.example.edu") as client:
        if logged_in:
            client.cookies.set("access_token", "test-session")
            client.cookies.set("csrf", "existing-csrf")
        response = client.get(prefix + "/test-token")
        assert response.status_code == 200
        assert response.headers["cache-control"] == "no-store"
        assert processed == []  # Loading or scanning the link must never ACK it.
        parser = FormToken()
        parser.feed(response.text)
        assert parser.value
        assert parser.value == client.cookies.get("csrf")
        result = client.post(prefix + "/test-token", data={"_csrf_token": parser.value})
        assert result.status_code == 200
        assert processed == ["test-token"]


def test_form_token_matches_cookie_when_session_exists_but_csrf_cookie_missing(ack_app):
    app, processed = ack_app
    with TestClient(app, base_url="https://d1.example.edu") as client:
        client.cookies.set("access_token", "test-session")
        page = client.get("/api/ntp/ack/test-token")
        parser = FormToken()
        parser.feed(page.text)
        assert parser.value == client.cookies.get("csrf")
        assert client.post("/api/ntp/ack/test-token", data={"_csrf_token": parser.value}).status_code == 200
        assert processed == ["test-token"]


@pytest.mark.parametrize("data", [{}, {"_csrf_token": "wrong"}, {"_csrf_token": ["existing-csrf", "wrong"]}])
def test_logged_in_confirmation_still_rejects_missing_wrong_and_duplicate_csrf(ack_app, data):
    app, processed = ack_app
    with TestClient(app, base_url="https://d1.example.edu") as client:
        client.cookies.set("access_token", "test-session")
        client.cookies.set("csrf", "existing-csrf")
        assert client.post("/api/ntp/ack/test-token", data=data).status_code == 403
        assert processed == []


def test_other_api_routes_still_require_csrf_header(ack_app):
    app, processed = ack_app
    with TestClient(app, base_url="https://d1.example.edu") as client:
        client.cookies.set("access_token", "test-session")
        client.cookies.set("csrf", "existing-csrf")
        assert client.post("/api/cases", data={"_csrf_token": "existing-csrf"}).status_code == 403
        assert client.post("/api/cases", json={}, headers={"X-CSRF-Token": "existing-csrf"}).status_code == 200
        assert processed == []


def test_confirmation_form_escapes_the_hidden_value():
    raw = '\"><script>alert(1)</script>'
    response = ntp._acknowledgement_confirmation_page("/api/ntp/ack/test-token", csrf_token=raw)
    assert b"<script>" not in response.body
    parser = FormToken()
    parser.feed(response.body.decode())
    assert parser.value == raw
