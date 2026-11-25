from __future__ import annotations

from fastapi.testclient import TestClient

from tests.conftest import FIXTURES, upload


def _create_track(client: TestClient) -> dict:
    response = upload(client, (FIXTURES / "silence.mp3").read_bytes(), "Range Track.mp3")
    assert response.status_code == 201, response.text
    return response.json()["track"]


def test_stream_full_and_range(auth_client: TestClient) -> None:
    track = _create_track(auth_client)
    url = track["stream_url"]

    full = auth_client.get(url)
    assert full.status_code == 200
    assert full.headers["content-type"] == "audio/mpeg"
    assert full.headers["accept-ranges"] == "bytes"
    assert len(full.content) > 1000

    partial = auth_client.get(url, headers={"Range": "bytes=0-99"})
    assert partial.status_code == 206
    assert len(partial.content) == 100
    assert partial.headers["content-range"].startswith("bytes 0-99/")
    assert partial.content == full.content[:100]


def test_stream_unsatisfiable_range(auth_client: TestClient) -> None:
    track = _create_track(auth_client)
    response = auth_client.get(track["stream_url"], headers={"Range": "bytes=99999999-"})
    assert response.status_code == 416


def test_stream_requires_auth(client: TestClient, auth_client: TestClient) -> None:
    track = _create_track(auth_client)
    client.cookies.clear()
    assert client.get(track["stream_url"]).status_code == 401
