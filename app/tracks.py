from __future__ import annotations

import logging
from typing import Any
from uuid import UUID

from app.config import Settings
from app.db import Database
from app.errors import ApiError
from app.schemas import StatsOut, TrackListOut, TrackOut

logger = logging.getLogger(__name__)

TRACK_COLUMNS = """
    id::text as id, title, artist, album, duration_ms, cover_name, cover_mime,
    file_name, file_size, sha256, created_at
"""

SORT_SQL = {
    "newest": "created_at desc, lower(title) asc",
    "title": "lower(title) asc, lower(artist) asc, created_at desc",
    "artist": "lower(artist) asc, lower(title) asc, created_at desc",
}


def normalize_uuid(value: str) -> str:
    try:
        return str(UUID(value))
    except (ValueError, AttributeError) as exc:
        raise ApiError(404, "track_not_found", "Трек не найден") from exc


def track_out(row: dict[str, Any]) -> TrackOut:
    track_id = row["id"]
    return TrackOut(
        id=track_id,
        title=row["title"],
        artist=row["artist"],
        album=row["album"],
        duration_ms=row["duration_ms"],
        cover_url=f"/api/tracks/{track_id}/cover" if row.get("cover_name") else None,
        stream_url=f"/api/tracks/{track_id}/stream",
        created_at=row["created_at"],
    )


def get_track_row(db: Database, track_id: str) -> dict[str, Any]:
    normalized = normalize_uuid(track_id)
    with db.connection() as conn:
        row = conn.execute(
            f"select {TRACK_COLUMNS} from tracks where id = %s::uuid",
            (normalized,),
        ).fetchone()
    if row is None:
        raise ApiError(404, "track_not_found", "Трек не найден")
    return row


def list_tracks(
    db: Database,
    *,
    query: str = "",
    sort: str = "newest",
    limit: int = 50,
    offset: int = 0,
) -> TrackListOut:
    where = ""
    params: list[Any] = []
    query = query.strip()
    if query:
        where = "where position(%s in search_text) > 0"
        params.append(query.casefold())

    order = SORT_SQL.get(sort, SORT_SQL["newest"])
    with db.connection() as conn:
        total = conn.execute(f"select count(*) as count from tracks {where}", params).fetchone()[
            "count"
        ]
        rows = conn.execute(
            f"""
            select {TRACK_COLUMNS}
            from tracks
            {where}
            order by {order}
            limit %s offset %s
            """,
            [*params, limit, offset],
        ).fetchall()
    return TrackListOut(
        tracks=[track_out(row) for row in rows],
        total=total,
        limit=limit,
        offset=offset,
    )


def stats(db: Database, user_id: str) -> StatsOut:
    with db.connection() as conn:
        row = conn.execute(
            """
            select
                (select count(*) from tracks) as tracks,
                (select coalesce(sum(file_size), 0) from tracks) as total_bytes,
                (select count(*) from favorites where user_id = %s::uuid) as favorites
            """,
            (user_id,),
        ).fetchone()
    return StatsOut(
        tracks=row["tracks"], total_bytes=int(row["total_bytes"]), favorites=row["favorites"]
    )


def delete_track(db: Database, settings: Settings, track_id: str) -> None:
    normalized = normalize_uuid(track_id)
    with db.connection() as conn:
        row = conn.execute(
            "delete from tracks where id = %s::uuid returning file_name, cover_name",
            (normalized,),
        ).fetchone()
        conn.commit()
    if row is None:
        raise ApiError(404, "track_not_found", "Трек не найден")

    for base, name in (
        (settings.tracks_path, row["file_name"]),
        (settings.covers_path, row["cover_name"]),
    ):
        if not name:
            continue
        path = (base / name).resolve()
        if not path.is_relative_to(base.resolve()):
            continue
        try:
            path.unlink(missing_ok=True)
        except OSError:
            logger.warning("could not remove file %s", path, exc_info=True)
