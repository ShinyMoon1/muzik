from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.auth import set_password
from tests.conftest import ADMIN_PASSWORD, ADMIN_USERNAME


def test_health(client: TestClient) -> None:
    response = client.get("/healthz")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"


def test_head_requests(client: TestClient) -> None:
    assert client.head("/healthz").status_code == 200
    assert client.head("/").status_code == 200
    assert client.head("/library").status_code == 200


PROTECTED_ROUTES = [
    ("GET", "/api/auth/me"),
    ("GET", "/api/tracks"),
    ("POST", "/api/tracks"),
    ("GET", "/api/tracks/00000000-0000-0000-0000-000000000000"),
    ("DELETE", "/api/tracks/00000000-0000-0000-0000-000000000000"),
    ("GET", "/api/tracks/00000000-0000-0000-0000-000000000000/stream"),
    ("GET", "/api/tracks/00000000-0000-0000-0000-000000000000/cover"),
    ("GET", "/api/favorites"),
    ("GET", "/api/favorites/ids"),
    ("PUT", "/api/favorites/00000000-0000-0000-0000-000000000000"),
    ("DELETE", "/api/favorites/00000000-0000-0000-0000-000000000000"),
    ("GET", "/api/stats"),
]


@pytest.mark.parametrize(("method", "path"), PROTECTED_ROUTES)
def test_every_api_route_requires_auth(client: TestClient, method: str, path: str) -> None:
    response = client.request(method, path, headers={"Content-Type": "audio/mpeg"})
    assert response.status_code == 401, (method, path, response.text)
    assert response.json()["error"]["code"] in {"unauthorized", "session_expired"}


def test_unauthorized_library(client: TestClient) -> None:
    assert client.get("/api/tracks").status_code == 401
    assert client.get("/api/favorites").status_code == 401


def test_login_and_me(client: TestClient) -> None:
    bad = client.post(
        "/api/auth/login",
        json={"username": ADMIN_USERNAME, "password": "wrong-password"},
    )
    assert bad.status_code == 401

    good = client.post(
        "/api/auth/login",
        json={"username": ADMIN_USERNAME, "password": ADMIN_PASSWORD},
    )
    assert good.status_code == 200
    assert good.json()["user"]["username"] == ADMIN_USERNAME

    me = client.get("/api/auth/me")
    assert me.status_code == 200
    assert me.json()["user"]["username"] == ADMIN_USERNAME


def test_password_reset_revokes_sessions(auth_client: TestClient, app) -> None:
    application, _ = app
    new_password = "brand-new-password-123"
    with application.state.db.connection() as conn:
        set_password(conn, ADMIN_USERNAME, new_password)

    assert auth_client.get("/api/auth/me").status_code == 401

    old = auth_client.post(
        "/api/auth/login",
        json={"username": ADMIN_USERNAME, "password": ADMIN_PASSWORD},
    )
    assert old.status_code == 401

    new = auth_client.post(
        "/api/auth/login",
        json={"username": ADMIN_USERNAME, "password": new_password},
    )
    assert new.status_code == 200


def test_logout_invalidates_session(auth_client: TestClient) -> None:
    assert auth_client.get("/api/auth/me").status_code == 200
    assert auth_client.post("/api/auth/logout").status_code == 204
    assert auth_client.get("/api/auth/me").status_code == 401
