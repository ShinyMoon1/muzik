from __future__ import annotations

import pytest
from pydantic import ValidationError

from app.config import Settings

BASE = {"_env_file": None, "database_url": "postgresql://muzik@localhost/muzik"}


def test_prod_requires_public_origin() -> None:
    with pytest.raises(ValidationError):
        Settings(**BASE, env="prod", public_origin="")


def test_allowed_hosts_include_public_origin_host() -> None:
    settings = Settings(
        **BASE,
        env="prod",
        public_origin="https://music.example.com",
        allowed_hosts="localhost,127.0.0.1",
    )
    assert "music.example.com" in settings.allowed_host_list
    assert "localhost" in settings.allowed_host_list


def test_origin_is_trimmed() -> None:
    settings = Settings(**BASE, public_origin="https://music.example.com/")
    assert settings.public_origin == "https://music.example.com"


def test_upload_limit_bytes() -> None:
    settings = Settings(**BASE, max_upload_mb=25)
    assert settings.upload_limit_bytes == 25 * 1024 * 1024
