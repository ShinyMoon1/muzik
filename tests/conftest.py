from __future__ import annotations

import base64
import os
import shutil
import socket
import subprocess
from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from mutagen.id3 import APIC, ID3, TALB, TIT2, TPE1

from app.auth import create_user
from app.config import Settings
from app.main import create_app

FIXTURES = Path(__file__).parent / "fixtures"
ADMIN_USERNAME = "admin"
ADMIN_PASSWORD = "correct-horse-battery"
PNG_1PX = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Z2S8AAAAASUVORK5CYII="
)


def _find_pg_binary(name: str) -> str:
    found = shutil.which(name)
    if found:
        return found
    candidates = sorted(
        Path("/usr/lib/postgresql").glob(f"*/bin/{name}"),
        key=lambda path: path.parent.parent.name,
        reverse=True,
    )
    if candidates:
        return str(candidates[0])
    raise RuntimeError(f"PostgreSQL binary not found: {name}")


def _free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


@pytest.fixture(scope="session")
def database_url(tmp_path_factory: pytest.TempPathFactory) -> Iterator[str]:
    external = os.environ.get("TEST_DATABASE_URL")
    if external:
        yield external
        return

    root = tmp_path_factory.mktemp("muzik-postgres")
    data = root / "data"
    socket_dir = root / "socket"
    socket_dir.mkdir()
    port = _free_port()
    initdb = _find_pg_binary("initdb")
    pg_ctl = _find_pg_binary("pg_ctl")
    createdb = _find_pg_binary("createdb")
    log = root / "postgres.log"

    init = subprocess.run(
        [
            initdb,
            "-D",
            str(data),
            "-U",
            "postgres",
            "-A",
            "trust",
            "--no-locale",
            "--encoding=UTF8",
        ],
        capture_output=True,
        text=True,
        env={**os.environ, "LC_ALL": "C"},
    )
    if init.returncode != 0:
        raise RuntimeError(f"initdb failed:\n{init.stdout}\n{init.stderr}")

    start = subprocess.run(
        [
            pg_ctl,
            "-D",
            str(data),
            "-l",
            str(log),
            "-o",
            f"-p {port} -k {socket_dir} -c listen_addresses=127.0.0.1",
            "-w",
            "start",
        ],
        capture_output=True,
        text=True,
    )
    if start.returncode != 0:
        raise RuntimeError(
            f"pg_ctl start failed:\n{start.stdout}\n{start.stderr}\n{log.read_text()}"
        )

    url = f"postgresql://postgres@127.0.0.1:{port}/muzik_test"
    created = subprocess.run(
        [createdb, "-h", "127.0.0.1", "-p", str(port), "-U", "postgres", "muzik_test"],
        capture_output=True,
        text=True,
    )
    if created.returncode != 0:
        raise RuntimeError(f"createdb failed:\n{created.stdout}\n{created.stderr}")

    try:
        yield url
    finally:
        subprocess.run(
            [pg_ctl, "-D", str(data), "-m", "fast", "stop"],
            capture_output=True,
            text=True,
        )


@pytest.fixture()
def settings(database_url: str, tmp_path: Path) -> Settings:
    static = tmp_path / "static"
    static.mkdir()
    (static / "index.html").write_text("<!doctype html><html><body>muzik test</body></html>")
    (static / "robots.txt").write_text("User-agent: *\nDisallow:\n")
    (static / "notes.md").write_text("# internal notes")
    return Settings(
        _env_file=None,
        env="dev",
        database_url=database_url,
        data_dir=tmp_path / "data",
        static_dir=static,
        secure_cookies=False,
        session_days=30,
        max_upload_mb=1,
        login_rpm=100,
        public_origin="",
        allowed_hosts="localhost,127.0.0.1,testserver",
    )


@pytest.fixture()
def app(settings: Settings):
    application = create_app(settings)
    with TestClient(application) as client:
        with application.state.db.connection() as conn:
            conn.execute("truncate users, tracks, sessions, favorites restart identity cascade")
            conn.commit()
            create_user(conn, ADMIN_USERNAME, ADMIN_PASSWORD)
        yield application, client


@pytest.fixture()
def client(app) -> Iterator[TestClient]:
    _application, test_client = app
    yield test_client


@pytest.fixture()
def auth_client(client: TestClient) -> Iterator[TestClient]:
    response = client.post(
        "/api/auth/login",
        json={"username": ADMIN_USERNAME, "password": ADMIN_PASSWORD},
    )
    assert response.status_code == 200, response.text
    yield client


@pytest.fixture()
def tagged_mp3(tmp_path: Path) -> tuple[bytes, str]:
    source = tmp_path / "tagged.mp3"
    shutil.copyfile(FIXTURES / "silence.mp3", source)
    tags = ID3()
    tags.add(TIT2(encoding=3, text=["Тестовый трек"]))
    tags.add(TPE1(encoding=3, text=["Тестовый артист"]))
    tags.add(TALB(encoding=3, text=["Тестовый альбом"]))
    tags.add(APIC(encoding=3, mime="image/png", type=3, desc="Cover", data=PNG_1PX))
    tags.save(source)
    return source.read_bytes(), "Тестовый артист - Тестовый трек.mp3"


def unique_mp3(label: str) -> bytes:
    """Silence plus a unique trailing marker so content hashes differ in tests.

    MP3 decoders and mutagen ignore trailing bytes after the last frame, so
    tags and duration stay intact.
    """
    return (FIXTURES / "silence.mp3").read_bytes() + b"\nunique:" + label.encode("utf-8")


def upload(client: TestClient, data: bytes, filename: str = "track.mp3"):
    return client.post(
        "/api/tracks",
        params={"filename": filename},
        content=data,
        headers={"Content-Type": "audio/mpeg"},
    )
