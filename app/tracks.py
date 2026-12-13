from __future__ import annotations

import logging
from typing import Any
from uuid import UUID

from app.config import Settings
from app.db import Database
from app.errors import ApiError
from app.schemas import FacetsOut, StatsOut, TrackListOut, TrackOut

logger = logging.getLogger(__name__)

TRACK_COLUMNS = """
    id::text as id, title, artist, album, genre, release_year, duration_ms,
    cover_name, cover_mime, file_name, file_size, sha256, uploaded_by::text as uploaded_by,
    created_at
"""

SORT_SQL = {
    "newest": "created_at desc, lower(title) asc",
    "title": "lower(title) asc, lower(artist) asc, created_at desc",
    "artist": "lower(artist) asc, lower(title) asc, created_at desc",
    "duration": "duration_ms asc, lower(title) asc",
    "year": "release_year desc nulls last, created_at desc",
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
        genre=row.get("genre") or "",
        release_year=row.get("release_year"),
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
    genre: str = "",
    year_from: int | None = None,
    year_to: int | None = None,
    min_duration: int | None = None,
    max_duration: int | None = None,
    sort: str = "newest",
    limit: int = 50,
    offset: int = 0,
) -> TrackListOut:
    clauses: list[str] = []
    params: list[Any] = []
    query = query.strip()
    if query:
        clauses.append("position(%s in search_text) > 0")
        params.append(query.casefold())
    if genre.strip():
        clauses.append("lower(genre) = lower(%s)")
        params.append(genre.strip())
    if year_from is not None:
        clauses.append("release_year >= %s")
        params.append(year_from)
    if year_to is not None:
        clauses.append("release_year <= %s")
        params.append(year_to)
    if min_duration is not None:
        clauses.append("duration_ms >= %s")
        params.append(min_duration * 1000)
    if max_duration is not None:
        clauses.append("duration_ms <= %s")
        params.append(max_duration * 1000)
    where = f"where {' and '.join(clauses)}" if clauses else ""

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


def facets(db: Database) -> FacetsOut:
    with db.connection() as conn:
        genres = [
            row["genre"]
            for row in conn.execute(
                """
                select genre from tracks
                where genre <> ''
                group by genre
                order by lower(genre)
                limit 300
                """
            ).fetchall()
        ]
        years = conn.execute(
            "select min(release_year) as min_year, max(release_year) as max_year from tracks"
        ).fetchone()
    return FacetsOut(
        genres=genres,
        min_year=years["min_year"],
        max_year=years["max_year"],
    )


def update_track(db: Database, track_id: str, changes: dict[str, Any]) -> TrackOut:
    normalized = normalize_uuid(track_id)
    fields: list[str] = []
    params: list[Any] = []
    for field in ("title", "artist", "album", "genre", "release_year"):
        if field not in changes:
            continue
        value = changes[field]
        if value is None and field != "release_year":
            continue
        fields.append(f"{field} = %s")
        params.append(value)
    if not fields:
        return track_out(get_track_row(db, normalized))

    with db.connection() as conn:
        row = conn.execute(
            f"""
            update tracks
            set {", ".join(fields)}, updated_at = now()
            where id = %s::uuid
            returning {TRACK_COLUMNS}
            """,
            [*params, normalized],
        ).fetchone()
        if row is None:
            conn.rollback()
            raise ApiError(404, "track_not_found", "Трек не найден")
        conn.execute(
            """
            update tracks
            set search_text = lower(
                title || ' ' || artist || ' ' || album || ' ' || genre
            )
            where id = %s::uuid
            """,
            (normalized,),
        )
        conn.commit()
        row = conn.execute(
            f"select {TRACK_COLUMNS} from tracks where id = %s::uuid", (normalized,)
        ).fetchone()
    return track_out(row)


def stats(db: Database, user_id: str) -> StatsOut:
    with db.connection() as conn:
        row = conn.execute(
            """
            select
                (select count(*) from tracks) as tracks,
                (select coalesce(sum(file_size), 0) from tracks) as total_bytes,
                (select count(*) from favorites where user_id = %s::uuid) as favorites,
                (select count(*) from playlists where owner_id = %s::uuid) as playlists,
                (select count(*) from listening_history where user_id = %s::uuid) as listened,
                (select count(*) from users) as users
            """,
            (user_id, user_id, user_id),
        ).fetchone()
    return StatsOut(
        tracks=row["tracks"],
        total_bytes=int(row["total_bytes"]),
        favorites=row["favorites"],
        playlists=row["playlists"],
        listened=row["listened"],
        users=row["users"],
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
