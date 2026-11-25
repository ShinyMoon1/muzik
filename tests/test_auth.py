from __future__ import annotations

from fastapi.testclient import TestClient

from tests.conftest import ADMIN_PASSWORD, ADMIN_USERNAME


def test_health(client: TestClient) -> None:
    response = client.get("/healthz")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"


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


def test_logout_invalidates_session(auth_client: TestClient) -> None:
    assert auth_client.get("/api/auth/me").status_code == 200
    assert auth_client.post("/api/auth/logout").status_code == 204
    assert auth_client.get("/api/auth/me").status_code == 401
