from __future__ import annotations

from fastapi.testclient import TestClient

from app.auth import create_user
from tests.conftest import ADMIN_PASSWORD, ADMIN_USERNAME, unique_mp3, upload

USER_PASSWORD = "listener-password"


def _register(client: TestClient, username: str, email: str) -> dict:
    response = client.post(
        "/api/auth/register",
        json={"username": username, "email": email, "password": USER_PASSWORD},
    )
    assert response.status_code == 201, response.text
    return response.json()


def _login(client: TestClient, username: str, password: str) -> None:
    response = client.post("/api/auth/login", json={"username": username, "password": password})
    assert response.status_code == 200, response.text


def _logout(client: TestClient) -> None:
    assert client.post("/api/auth/logout").status_code == 204


def _make_user(app, username: str, *, role: str = "user") -> dict:
    application, _client = app
    with application.state.db.connection() as conn:
        return create_user(
            conn,
            username,
            USER_PASSWORD,
            email=f"{username}@example.com",
            role=role,
        )


def test_registration_verification_and_login(client: TestClient, app, monkeypatch) -> None:
    application, _client = app
    settings = application.state.settings
    settings.smtp_host = "smtp.test"
    settings.smtp_from = "music@test"
    sent: dict[str, str] = {}

    def capture(_settings, to: str, token: str, *, changing: bool = False) -> bool:
        sent["to"] = to
        sent["token"] = token
        return True

    monkeypatch.setattr("app.emails.send_verification", capture)

    body = _register(client, "new-user", "New-User@Example.com")
    assert body["verification_required"] is True
    assert body["user"]["role"] == "user"
    assert body["user"]["email"] == "new-user@example.com"
    assert sent["to"] == "new-user@example.com"
    assert client.get("/api/auth/me").status_code == 401

    unverified = client.post(
        "/api/auth/login",
        json={"username": "new-user", "password": USER_PASSWORD},
    )
    assert unverified.status_code == 403
    assert unverified.json()["error"]["code"] == "email_not_verified"

    verified = client.post("/api/auth/verify-email", json={"token": sent["token"]})
    assert verified.status_code == 200, verified.text
    assert verified.json()["user"]["email_verified"] is True
    assert client.get("/api/auth/me").json()["user"]["username"] == "new-user"

    duplicate = client.post(
        "/api/auth/register",
        json={"username": "other", "email": "new-user@example.com", "password": USER_PASSWORD},
    )
    assert duplicate.status_code == 409
    assert duplicate.json()["error"]["code"] == "email_taken"


def test_first_registered_user_becomes_admin(client: TestClient, app, monkeypatch) -> None:
    application, _client = app
    settings = application.state.settings
    settings.smtp_host = "smtp.test"
    settings.smtp_from = "music@test"
    monkeypatch.setattr("app.emails.send_verification", lambda *a, **k: True)
    with application.state.db.connection() as conn:
        conn.execute("delete from users")
        conn.commit()
    body = _register(client, "owner", "owner@example.com")
    assert body["user"]["role"] == "admin"


def test_password_reset_revokes_sessions(client: TestClient, app, monkeypatch) -> None:
    application, _client = app
    _make_user(app, "reset-user")
    _login(client, "reset-user", USER_PASSWORD)
    assert client.get("/api/auth/me").status_code == 200

    sent: dict[str, str] = {}
    monkeypatch.setattr(
        "app.emails.send_password_reset",
        lambda _settings, to, token: sent.update(to=to, token=token) or True,
    )
    reset = client.post("/api/auth/forgot-password", json={"email": "reset-user@example.com"})
    assert reset.status_code == 202
    assert sent["to"] == "reset-user@example.com"

    new_password = "brand-new-password"
    reset = client.post(
        "/api/auth/reset-password",
        json={"token": sent["token"], "password": new_password},
    )
    assert reset.status_code == 204, reset.text
    assert client.get("/api/auth/me").status_code == 401

    reused = client.post(
        "/api/auth/reset-password",
        json={"token": sent["token"], "password": "another-password"},
    )
    assert reused.status_code == 400

    _login(client, "reset-user", new_password)
    assert client.get("/api/auth/me").status_code == 200


def test_role_permissions_and_last_admin_guard(auth_client: TestClient, app) -> None:
    _make_user(app, "listener")
    created = upload(auth_client, unique_mp3("role-track"), "common-track.mp3")
    assert created.status_code == 201
    track_id = created.json()["track"]["id"]

    admin_id = auth_client.get("/api/auth/me").json()["user"]["id"]
    guard = auth_client.patch(f"/api/admin/users/{admin_id}", json={"role": "user"})
    assert guard.status_code == 409
    assert guard.json()["error"]["code"] == "last_admin"

    _logout(auth_client)
    _login(auth_client, "listener", USER_PASSWORD)

    forbidden = auth_client.delete(f"/api/tracks/{track_id}")
    assert forbidden.status_code == 403
    forbidden_patch = auth_client.patch(f"/api/tracks/{track_id}", json={"genre": "Rock"})
    assert forbidden_patch.status_code == 403
    assert auth_client.get("/api/admin/users").status_code == 403

    _logout(auth_client)
    _login(auth_client, ADMIN_USERNAME, ADMIN_PASSWORD)
    edited = auth_client.patch(
        f"/api/tracks/{track_id}",
        json={"genre": "Rock", "release_year": 1999},
    )
    assert edited.status_code == 200, edited.text
    assert edited.json()["genre"] == "Rock"
    assert edited.json()["release_year"] == 1999

    filtered = auth_client.get(
        "/api/tracks", params={"genre": "rock", "year_from": 1990, "year_to": 2000}
    )
    assert filtered.status_code == 200
    assert filtered.json()["total"] == 1

    facets = auth_client.get("/api/tracks/facets")
    assert facets.status_code == 200
    assert "Rock" in facets.json()["genres"]


def test_admin_can_block_user_and_manage_roles(auth_client: TestClient, app) -> None:
    user = _make_user(app, "blockable")
    patched = auth_client.patch(
        f"/api/admin/users/{user['id']}", json={"role": "admin", "email_verified": True}
    )
    assert patched.status_code == 200, patched.text
    assert patched.json()["role"] == "admin"

    _logout(auth_client)
    _login(auth_client, "blockable", USER_PASSWORD)
    assert auth_client.get("/api/auth/me").status_code == 200
    _logout(auth_client)
    _login(auth_client, ADMIN_USERNAME, ADMIN_PASSWORD)

    blocked = auth_client.patch(f"/api/admin/users/{user['id']}", json={"blocked": True})
    assert blocked.status_code == 200
    assert blocked.json()["blocked"] is True

    # The demoted admin can no longer be used as the last-admin loophole.
    demote = auth_client.patch(f"/api/admin/users/{user['id']}", json={"role": "user"})
    assert demote.status_code == 200

    _logout(auth_client)
    denied = auth_client.post(
        "/api/auth/login", json={"username": "blockable", "password": USER_PASSWORD}
    )
    assert denied.status_code == 403
    assert denied.json()["error"]["code"] == "account_blocked"

    stats = auth_client.get("/api/admin/stats")
    # Unauthenticated after logout, but the route must still answer 401 cleanly.
    assert stats.status_code == 401


def test_playlist_privacy_and_order(auth_client: TestClient, app) -> None:
    _make_user(app, "listener")
    _make_user(app, "outsider")
    track = upload(auth_client, unique_mp3("playlist-track"), "playlist-track.mp3").json()["track"]

    _logout(auth_client)
    _login(auth_client, "listener", USER_PASSWORD)
    created = auth_client.post(
        "/api/playlists", json={"name": "Мой плейлист", "description": "Личный"}
    )
    assert created.status_code == 201, created.text
    playlist = created.json()["playlist"]
    assert playlist["is_public"] is False
    assert auth_client.get(f"/api/playlists/{playlist['id']}").status_code == 200

    assert (
        auth_client.post(
            f"/api/playlists/{playlist['id']}/tracks", json={"track_id": track["id"]}
        ).status_code
        == 204
    )
    detail = auth_client.get(f"/api/playlists/{playlist['id']}").json()
    assert [item["id"] for item in detail["tracks"]] == [track["id"]]

    _logout(auth_client)
    _login(auth_client, "outsider", USER_PASSWORD)
    assert auth_client.get(f"/api/playlists/{playlist['id']}").status_code == 404
    # A private playlist cannot be edited by a non-owner.
    assert (
        auth_client.patch(f"/api/playlists/{playlist['id']}", json={"name": "Hijack"}).status_code
        == 404
    )

    _logout(auth_client)
    _login(auth_client, ADMIN_USERNAME, ADMIN_PASSWORD)
    assert auth_client.get(f"/api/playlists/{playlist['id']}").status_code == 200

    _logout(auth_client)
    _login(auth_client, "listener", USER_PASSWORD)
    public = auth_client.patch(f"/api/playlists/{playlist['id']}", json={"is_public": True})
    assert public.status_code == 200
    assert public.json()["playlist"]["is_public"] is True

    _logout(auth_client)
    _login(auth_client, ADMIN_USERNAME, ADMIN_PASSWORD)
    visible = auth_client.get(f"/api/playlists/{playlist['id']}")
    assert visible.status_code == 200
    assert visible.json()["playlist"]["owner_name"] == "listener"
    listed = auth_client.get("/api/playlists", params={"scope": "public"})
    assert listed.status_code == 200
    assert any(item["id"] == playlist["id"] for item in listed.json()["playlists"])


def test_history_and_recommendations(auth_client: TestClient, app) -> None:
    _make_user(app, "listener")
    first = upload(auth_client, unique_mp3("history-one"), "History Artist - One.mp3").json()[
        "track"
    ]
    upload(auth_client, unique_mp3("history-two"), "Other Artist - Two.mp3")
    auth_client.patch(f"/api/tracks/{first['id']}", json={"genre": "Jazz", "release_year": 2005})

    _logout(auth_client)
    _login(auth_client, "listener", USER_PASSWORD)
    assert auth_client.post("/api/history", json={"track_id": first["id"]}).status_code == 204
    assert auth_client.post("/api/history", json={"track_id": first["id"]}).status_code == 204

    history = auth_client.get("/api/history")
    assert history.status_code == 200
    assert history.json()["total"] == 1
    assert history.json()["items"][0]["track"]["id"] == first["id"]

    recommended = auth_client.get("/api/recommendations")
    assert recommended.status_code == 200
    assert all(item["id"] != first["id"] for item in recommended.json()["tracks"])

    assert auth_client.delete("/api/history").status_code == 204
    assert auth_client.get("/api/history").json()["total"] == 0
