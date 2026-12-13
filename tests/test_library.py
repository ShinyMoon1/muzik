from __future__ import annotations

from fastapi.testclient import TestClient

from tests.conftest import unique_mp3, upload


def _upload(client: TestClient, filename: str) -> dict:
    response = upload(client, unique_mp3(filename), filename)
    assert response.status_code == 201, response.text
    return response.json()["track"]


def test_search_is_case_insensitive_for_cyrillic(auth_client: TestClient) -> None:
    _upload(auth_client, "Кино - Группа крови.mp3")
    _upload(auth_client, "Aria - Беспечный ангел.mp3")

    lower = auth_client.get("/api/tracks", params={"q": "группа"})
    assert lower.status_code == 200
    assert lower.json()["total"] == 1
    assert lower.json()["tracks"][0]["artist"] == "Кино"

    upper = auth_client.get("/api/tracks", params={"q": "КИНО"})
    assert upper.status_code == 200
    assert upper.json()["total"] == 1


def test_sort_and_pagination(auth_client: TestClient) -> None:
    _upload(auth_client, "Zeta - Beta.mp3")
    _upload(auth_client, "Alpha - Gamma.mp3")

    by_title = auth_client.get("/api/tracks", params={"sort": "title", "limit": 1})
    assert by_title.status_code == 200
    body = by_title.json()
    assert body["total"] == 2
    assert len(body["tracks"]) == 1
    assert body["tracks"][0]["title"] == "Beta"

    second_page = auth_client.get("/api/tracks", params={"sort": "title", "limit": 1, "offset": 1})
    assert second_page.json()["tracks"][0]["title"] == "Gamma"


def test_favorites_flow(auth_client: TestClient) -> None:
    track = _upload(auth_client, "Favorite - Me.mp3")
    track_id = track["id"]

    assert auth_client.put(f"/api/favorites/{track_id}").status_code == 204
    assert auth_client.put(f"/api/favorites/{track_id}").status_code == 204

    listed = auth_client.get("/api/favorites")
    assert listed.status_code == 200
    assert listed.json()["total"] == 1
    assert listed.json()["tracks"][0]["id"] == track_id

    ids = auth_client.get("/api/favorites/ids")
    assert ids.json()["ids"] == [track_id]

    stats = auth_client.get("/api/stats")
    assert stats.json()["favorites"] == 1

    assert auth_client.delete(f"/api/favorites/{track_id}").status_code == 204
    assert auth_client.get("/api/favorites").json()["total"] == 0


def test_favorite_unknown_track(auth_client: TestClient) -> None:
    response = auth_client.put("/api/favorites/00000000-0000-0000-0000-000000000000")
    assert response.status_code == 404


def test_spa_and_api_404(client: TestClient) -> None:
    page = client.get("/")
    assert page.status_code == 200
    assert "muzik test" in page.text

    missing = client.get("/api/nope")
    assert missing.status_code == 404
    assert missing.json()["error"]["code"] == "not_found"

    dotfile = client.get("/.env")
    assert dotfile.status_code == 404
    assert dotfile.json()["error"]["code"] == "not_found"

    # Only known web asset types are served from the static dir; a stray file
    # with another suffix must not leak through the SPA fallback.
    allowed = client.get("/robots.txt")
    assert allowed.status_code == 200
    blocked = client.get("/notes.md")
    assert blocked.status_code == 404
    assert blocked.json()["error"]["code"] == "not_found"
