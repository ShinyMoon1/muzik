from __future__ import annotations

import pytest
from pydantic import ValidationError

from app.config import Settings

BASE = {"_env_file": None, "database_url": "postgresql://muzik@localhost/muzik"}


def test_prod_requires_public_origin() -> None:
    with pytest.raises(ValidationError):
        Settings(**BASE, env="prod", public_origin="", secure_cookies=True)


def test_prod_requires_secure_cookies() -> None:
    with pytest.raises(ValidationError):
        Settings(
            **BASE,
            env="prod",
            public_origin="https://music.example.com",
            secure_cookies=False,
        )


def test_allowed_hosts_include_public_origin_host() -> None:
    settings = Settings(
        **BASE,
        env="prod",
        public_origin="https://music.example.com",
        secure_cookies=True,
        allowed_hosts="localhost,127.0.0.1",
        smtp_host="smtp.example.com",
        smtp_from="music@example.com",
    )
    assert "music.example.com" in settings.allowed_host_list
    assert "localhost" in settings.allowed_host_list


def test_prod_requires_smtp_when_verification_enabled() -> None:
    with pytest.raises(ValidationError, match="SMTP is required"):
        Settings(
            **BASE,
            env="prod",
            public_origin="https://music.example.com",
            secure_cookies=True,
        )


def test_prod_allows_smtp_optional_when_verification_disabled() -> None:
    settings = Settings(
        **BASE,
        env="prod",
        public_origin="https://music.example.com",
        secure_cookies=True,
        email_verification=False,
    )
    assert settings.verification_required is False


def test_dev_without_smtp_auto_verifies() -> None:
    settings = Settings(**BASE)
    assert settings.verification_required is False


def test_dev_with_smtp_requires_verification() -> None:
    settings = Settings(**BASE, smtp_host="smtp.example.com", smtp_from="music@example.com")
    assert settings.verification_required is True


def test_origin_is_trimmed() -> None:
    settings = Settings(**BASE, public_origin="https://music.example.com/")
    assert settings.public_origin == "https://music.example.com"


def test_upload_limit_bytes() -> None:
    settings = Settings(**BASE, max_upload_mb=25)
    assert settings.upload_limit_bytes == 25 * 1024 * 1024
