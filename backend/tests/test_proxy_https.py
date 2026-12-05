"""Exercise the deployed Uvicorn proxy boundary without starting app workers."""

import asyncio
import json
import re
from pathlib import Path

import httpx
import pytest
import uvicorn
from fastapi import FastAPI, Request
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import auth, models, users


ROOT = Path(__file__).resolve().parents[2]
PROXY_PEER = ("172.20.0.8", 43210)
PROXY_HEADERS = {"X-Forwarded-Proto": "https", "X-Forwarded-For": "203.0.113.25"}


def _backend_compose():
    compose = (ROOT / "docker-compose.yml").read_text(encoding="utf-8")
    return compose.split("\n  backend:\n", 1)[1].split("\n  frontend:\n", 1)[0]


def _load_server(app, monkeypatch, *, compose=True):
    # Use the checked-in deployment setting, so deleting it reproduces the bug.
    monkeypatch.delenv("FORWARDED_ALLOW_IPS", raising=False)
    if compose:
        match = re.search(r"^\s+- FORWARDED_ALLOW_IPS=(.+)$", _backend_compose(), re.M)
        if match:
            monkeypatch.setenv("FORWARDED_ALLOW_IPS", match[1].strip())
    dockerfile = (ROOT / "backend" / "Dockerfile").read_text(encoding="utf-8")
    command = json.loads(next(line[4:] for line in dockerfile.splitlines() if line.startswith("CMD ")))
    options = {"proxy_headers": True} if "--proxy-headers" in command else {}
    config = uvicorn.Config(app, lifespan="off", log_config=None, **options)
    config.load()
    return config.loaded_app


def _request(app, method, path, *, host="d1.csjsecurity.com", follow_redirects=False, **kwargs):
    async def send():
        transport = httpx.ASGITransport(app=app, client=PROXY_PEER)
        async with httpx.AsyncClient(transport=transport, base_url=f"http://{host}") as client:
            return await client.request(
                method, path, headers=PROXY_HEADERS, follow_redirects=follow_redirects, **kwargs
            )

    return asyncio.run(send())


@pytest.fixture
def app():
    application = FastAPI()
    application.include_router(auth.router)
    application.include_router(users.router)

    @application.post("/proxy-check")
    async def proxy_check(request: Request):
        return {"scheme": request.url.scheme, "client": request.client.host,
                "method": request.method, "body": (await request.body()).decode()}

    return application


@pytest.mark.parametrize("method,path", [
    ("POST", "/api/auth/token/"),
    ("POST", "/api/auth/refresh/"),
    ("POST", "/api/auth/mfa/verify/"),
    ("GET", "/api/users/"),
])
def test_proxy_slash_redirects_stay_https(app, monkeypatch, method, path):
    response = _request(_load_server(app, monkeypatch), method, path + "?next=%2Fcases&check=1")
    assert response.status_code == 307
    assert response.headers["location"] == "https://d1.csjsecurity.com" + path.rstrip("/") + "?next=%2Fcases&check=1"


def test_lan_redirect_preserves_https_and_published_port(app, monkeypatch):
    response = _request(_load_server(app, monkeypatch), "POST", "/api/auth/token/", host="nas.local:48080")
    assert response.status_code == 307
    assert response.headers["location"] == "https://nas.local:48080/api/auth/token"


def test_redirect_preserves_post_body_and_client_ip(app, monkeypatch):
    response = _request(_load_server(app, monkeypatch), "POST", "/proxy-check/",
                        content="dummy-only", follow_redirects=True)
    assert [r.status_code for r in response.history] == [307]
    assert response.json() == {"scheme": "https", "client": "203.0.113.25",
                               "method": "POST", "body": "dummy-only"}


def test_standalone_server_ignores_untrusted_forwarded_headers(app, monkeypatch):
    response = _request(_load_server(app, monkeypatch, compose=False), "POST", "/proxy-check", content="control")
    assert response.json() == {"scheme": "http", "client": PROXY_PEER[0],
                               "method": "POST", "body": "control"}


def test_real_login_and_protected_routes_still_reject_unauthenticated_requests(app, monkeypatch):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    models.Base.metadata.create_all(engine)
    sessions = sessionmaker(bind=engine)

    def get_test_db():
        with sessions() as db:
            yield db

    app.dependency_overrides[auth.get_db] = get_test_db
    monkeypatch.setattr(auth, "_oidc_enabled", lambda: False)
    # Audit storage is migration-managed and outside this transport test.
    monkeypatch.setattr(auth, "log_event", lambda *args, **kwargs: None)
    server = _load_server(app, monkeypatch)
    try:
        response = _request(server, "POST", "/api/auth/token/", follow_redirects=True,
                            data={"username": "transport-test", "password": "dummy-only"})
        assert response.history[0].headers["location"].startswith("https://")
        assert response.status_code == 401
        assert response.json() == {"detail": "Invalid credentials"}
        assert _request(server, "GET", "/api/users").status_code == 401
        assert _request(server, "POST", "/api/auth/refresh").status_code == 401
    finally:
        engine.dispose()


def test_compose_proxy_trust_requires_unpublished_backend():
    backend = _backend_compose()
    assert not re.search(r"^    (ports|network_mode):", backend, re.M)
    # Do not bake wildcard trust into the image used by standalone deployments.
    dockerfile = (ROOT / "backend" / "Dockerfile").read_text(encoding="utf-8")
    assert "FORWARDED_ALLOW_IPS" not in dockerfile
    assert "--forwarded-allow-ips" not in dockerfile
