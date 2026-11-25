from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient

from tests.conftest import FIXTURES, upload


def test_upload_extracts_tags_and_cover(auth_client: TestClient, tagged_mp3, app) -> None:
    data, filename = tagged_mp3
    response = upload(auth_client, data, filename)
    assert response.status_code == 201, response.text
    track = response.json()["track"]
    assert track["title"] == "Тестовый трек"
    assert track["artist"] == "Тестовый артист"
    assert track["album"] == "Тестовый альбом"
    assert track["duration_ms"] > 0
    assert track["cover_url"] == f"/api/tracks/{track['id']}/cover"

    application, _client = app
    tracks_path: Path = application.state.settings.tracks_path
    covers_path: Path = application.state.settings.covers_path
    assert (tracks_path / f"{track['id']}.mp3").is_file()
    assert list(covers_path.glob(f"{track['id']}.*"))

    cover = auth_client.get(track["cover_url"])
    assert cover.status_code == 200
    assert cover.headers["content-type"] == "image/png"


def test_upload_falls_back_to_filename(auth_client: TestClient) -> None:
    data = (FIXTURES / "silence.mp3").read_bytes()
    response = upload(auth_client, data, "Кино - Группа крови.mp3")
    assert response.status_code == 201, response.text
    track = response.json()["track"]
    assert track["title"] == "Группа крови"
    assert track["artist"] == "Кино"


def test_duplicate_upload(auth_client: TestClient, tagged_mp3) -> None:
    data, filename = tagged_mp3
    first = upload(auth_client, data, filename)
    assert first.status_code == 201

    second = upload(auth_client, data, filename)
    assert second.status_code == 409
    error = second.json()["error"]
    assert error["code"] == "duplicate_track"
    assert error["details"]["track"]["id"] == first.json()["track"]["id"]


def test_upload_rejects_bad_content_type(auth_client: TestClient) -> None:
    response = auth_client.post(
        "/api/tracks",
        params={"filename": "x.mp3"},
        content=b"hello",
        headers={"Content-Type": "text/plain"},
    )
    assert response.status_code == 415


def test_upload_rejects_non_mp3(auth_client: TestClient) -> None:
    response = upload(auth_client, b"not an mp3 at all")
    assert response.status_code == 415


def test_upload_rejects_oversized(auth_client: TestClient) -> None:
    payload = b"\xff\xfb" + b"\x00" * (1024 * 1024 + 100)
    response = upload(auth_client, payload)
    assert response.status_code == 413


def test_upload_requires_auth(client: TestClient) -> None:
    response = upload(client, b"ID3")
    assert response.status_code == 401


def test_delete_track_removes_file(auth_client: TestClient, app) -> None:
    data = (FIXTURES / "silence.mp3").read_bytes()
    created = upload(auth_client, data, "Удаляемый трек.mp3")
    assert created.status_code == 201
    track_id = created.json()["track"]["id"]

    application, _client = app
    file_path = application.state.settings.tracks_path / f"{track_id}.mp3"
    assert file_path.is_file()

    deleted = auth_client.delete(f"/api/tracks/{track_id}")
    assert deleted.status_code == 204
    assert not file_path.exists()
    assert auth_client.get(f"/api/tracks/{track_id}/stream").status_code == 404
