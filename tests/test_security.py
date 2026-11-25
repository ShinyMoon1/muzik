from __future__ import annotations

from fastapi.testclient import TestClient

from app.main import create_app
from tests.conftest import ADMIN_PASSWORD, ADMIN_USERNAME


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

        allowed = client.post(
            "/api/auth/login",
            json={"username": ADMIN_USERNAME, "password": ADMIN_PASSWORD},
            headers={"Origin": "https://music.example.com"},
        )
        assert allowed.status_code == 200
        assert "secure" in allowed.headers["set-cookie"].lower()
