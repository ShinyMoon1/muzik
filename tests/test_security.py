from __future__ import annotations

from fastapi.testclient import TestClient

from app.auth import LoginLimiter
from app.main import create_app
from tests.conftest import ADMIN_PASSWORD, ADMIN_USERNAME


def test_login_limiter_keys_are_independent() -> None:
    limiter = LoginLimiter(2)
    assert limiter.allow("ip:a", "user:admin")
    assert limiter.allow("ip:a", "user:admin")
    assert not limiter.allow("ip:a", "user:admin")
    assert limiter.allow("ip:b", "user:admin") is False
    assert limiter.allow("ip:b", "user:other")
    limiter.reset("ip:a", "user:admin")
    assert limiter.allow("ip:a", "user:admin")


def test_auth_body_limit_and_validation_does_not_echo_password(client: TestClient) -> None:
    too_large = client.post(
        "/api/auth/login",
        content=b"{" + b"x" * (65 * 1024),
        headers={"Content-Type": "application/json"},
    )
    assert too_large.status_code == 413
    assert too_large.json()["error"]["code"] == "payload_too_large"

    marker = "s3cret-" + "x" * 300
    invalid = client.post(
        "/api/auth/login",
        json={"username": ADMIN_USERNAME, "password": marker},
    )
    assert invalid.status_code == 422
    assert marker not in invalid.text
    assert invalid.json()["error"]["code"] == "validation_error"


def test_prod_security_headers_and_origin(app, settings) -> None:
    # `app` is requested so the shared database is migrated and the admin exists.
    prod_settings = settings.model_copy(
        update={
            "env": "prod",
            "public_origin": "https://music.example.com",
            "secure_cookies": True,
        }
    )
    application = create_app(prod_settings)

    with TestClient(application, base_url="https://music.example.com") as client:
        page = client.get("/")
        assert page.status_code == 200
        assert "default-src 'self'" in page.headers["content-security-policy"]
        assert page.headers["strict-transport-security"].startswith("max-age=")
        assert page.headers["x-frame-options"] == "DENY"

        blocked = client.post(
            "/api/auth/login",
            json={"username": ADMIN_USERNAME, "password": ADMIN_PASSWORD},
            headers={"Origin": "https://evil.example"},
        )
        assert blocked.status_code == 403
        assert blocked.json()["error"]["code"] == "bad_origin"

        no_origin = client.post(
            "/api/auth/login",
            json={"username": ADMIN_USERNAME, "password": ADMIN_PASSWORD},
        )
        assert no_origin.status_code == 403
        assert no_origin.json()["error"]["code"] == "bad_origin"

        allowed = client.post(
            "/api/auth/login",
            json={"username": ADMIN_USERNAME, "password": ADMIN_PASSWORD},
            headers={"Origin": "https://music.example.com"},
        )
        assert allowed.status_code == 200
        assert "secure" in allowed.headers["set-cookie"].lower()
