from __future__ import annotations

from pathlib import Path
from typing import Literal
from urllib.parse import urlparse

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Runtime configuration. Every value can be set via MUZIK_* env vars."""

    model_config = SettingsConfigDict(
        env_prefix="MUZIK_",
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    env: Literal["dev", "prod"] = "dev"
    database_url: str
    data_dir: Path = Path("./data")
    static_dir: Path = Path("./app/static")

    secure_cookies: bool = False
    session_days: int = Field(default=30, ge=1, le=365)
    max_upload_mb: int = Field(default=100, ge=1, le=2048)
    login_rpm: int = Field(default=5, ge=1, le=100)

    log_level: str = "INFO"
    public_origin: str = ""
    allowed_hosts: str = "localhost,127.0.0.1,testserver"

    @field_validator("database_url")
    @classmethod
    def _database_url_not_empty(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("MUZIK_DATABASE_URL is required")
        return value

    @field_validator("public_origin")
    @classmethod
    def _trim_origin(cls, value: str) -> str:
        return value.strip().rstrip("/")

    @model_validator(mode="after")
    def _prod_requires_origin(self) -> Settings:
        if self.env == "prod" and not self.public_origin:
            raise ValueError(
                "MUZIK_PUBLIC_ORIGIN is required in prod (e.g. https://music.example.com)"
            )
        return self

    @property
    def is_prod(self) -> bool:
        return self.env == "prod"

    @property
    def upload_limit_bytes(self) -> int:
        return self.max_upload_mb * 1024 * 1024

    @property
    def session_cookie_name(self) -> str:
        return "muzik_session"

    @property
    def allowed_host_list(self) -> list[str]:
        hosts = [host.strip() for host in self.allowed_hosts.split(",") if host.strip()]
        if self.public_origin:
            origin_host = urlparse(self.public_origin).hostname
            if origin_host and origin_host not in hosts:
                hosts.append(origin_host)
        return hosts

    @property
    def data_path(self) -> Path:
        return self.data_dir.resolve()

    @property
    def tracks_path(self) -> Path:
        return self.data_path / "tracks"

    @property
    def covers_path(self) -> Path:
        return self.data_path / "covers"

    @property
    def tmp_path(self) -> Path:
        return self.data_path / "tmp"

    @property
    def static_path(self) -> Path:
        return self.static_dir.resolve()

    def ensure_dirs(self) -> None:
        for path in (self.data_path, self.tracks_path, self.covers_path, self.tmp_path):
            path.mkdir(parents=True, exist_ok=True)
