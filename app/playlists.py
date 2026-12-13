from __future__ import annotations

from typing import Any
from uuid import UUID

from psycopg.errors import ForeignKeyViolation

from app.db import Database
from app.errors import ApiError
from app.schemas import (
    PlaylistCreateIn,
    PlaylistDetailOut,
    PlaylistListOut,
    PlaylistOut,
    PlaylistUpdateIn,
)
from app.tracks import track_out

MAX_TRACKS = 5000

PLAYLIST_COLUMNS = """
    p.id::text as id, p.name, p.description, p.is_public,
    p.owner_id::text as owner_id,
    coalesce(nullif(u.display_name, ''), u.username) as owner_name,
    p.created_at, p.updated_at,
    (select count(*) from playlist_tracks pt where pt.playlist_id = p.id) as track_count,
    (
        select t.id::text
        from playlist_tracks pt
        join tracks t on t.id = pt.track_id
        where pt.playlist_id = p.id and t.cover_name is not null
        order by pt.position, pt.added_at
        limit 1
    ) as cover_track_id
"""

PLAYLIST_TRACK_COLUMNS = """
    t.id::text as id, t.title, t.artist, t.album, t.genre, t.release_year,
    t.duration_ms, t.cover_name, t.cover_mime, t.file_name, t.file_size,
    t.sha256, t.uploaded_by::text as uploaded_by, t.created_at
"""


def normalize_playlist_id(value: str) -> str:
    try:
        return str(UUID(value))
    except (ValueError, AttributeError) as exc:
        raise ApiError(404, "playlist_not_found", "Плейлист не найден") from exc


def playlist_out(row: dict[str, Any]) -> PlaylistOut:
    cover_id = row.get("cover_track_id")
    return PlaylistOut(
        id=row["id"],
        name=row["name"],
        description=row["description"],
        is_public=row["is_public"],
        owner_id=row["owner_id"],
        owner_name=row["owner_name"],
        track_count=row["track_count"],
        cover_url=f"/api/tracks/{cover_id}/cover" if cover_id else None,
        created_at=row["created_at"],
        updated_at=row["updated_at"],
    )


def list_playlists(db: Database, user_id: str, scope: str) -> PlaylistListOut:
    if scope == "mine":
        where = "p.owner_id = %s::uuid"
        params: tuple = (user_id,)
    else:
        where = "p.is_public = true"
        params = ()
    with db.connection() as conn:
        rows = conn.execute(
            f"""
            select {PLAYLIST_COLUMNS}
            from playlists p
            join users u on u.id = p.owner_id
            where {where}
            order by p.updated_at desc
            limit 500
            """,
            params,
        ).fetchall()
    return PlaylistListOut(playlists=[playlist_out(row) for row in rows])


def _playlist_row(conn, playlist_id: str) -> dict[str, Any] | None:
    return conn.execute(
        f"""
        select {PLAYLIST_COLUMNS}
        from playlists p
        join users u on u.id = p.owner_id
        where p.id = %s::uuid
        """,
        (playlist_id,),
    ).fetchone()


def get_playlist(
    db: Database, user_id: str, playlist_id: str, *, admin: bool = False
) -> PlaylistDetailOut:
    normalized = normalize_playlist_id(playlist_id)
    with db.connection() as conn:
        row = _playlist_row(conn, normalized)
        if row is None:
            raise ApiError(404, "playlist_not_found", "Плейлист не найден")
        if not row["is_public"] and row["owner_id"] != user_id and not admin:
            raise ApiError(404, "playlist_not_found", "Плейлист не найден")
        tracks = conn.execute(
            f"""
            select {PLAYLIST_TRACK_COLUMNS}
            from playlist_tracks pt
            join tracks t on t.id = pt.track_id
            where pt.playlist_id = %s::uuid
            order by pt.position, pt.added_at
            """,
            (normalized,),
        ).fetchall()
    return PlaylistDetailOut(
        playlist=playlist_out(row),
        tracks=[track_out(track) for track in tracks],
    )


def create_playlist(db: Database, user_id: str, payload: PlaylistCreateIn) -> PlaylistDetailOut:
    name = " ".join(payload.name.split())[:100]
    if not name:
        raise ApiError(422, "invalid_name", "Название плейлиста не может быть пустым")
    description = payload.description.strip()[:500]
    with db.connection() as conn:
        row = conn.execute(
            """
            insert into playlists (owner_id, name, description, is_public)
            values (%s::uuid, %s, %s, %s)
            returning id::text as id
            """,
            (user_id, name, description, payload.is_public),
        ).fetchone()
        conn.commit()
    return get_playlist(db, user_id, row["id"])


def _assert_can_edit(row: dict[str, Any], user_id: str, admin: bool) -> None:
    if row["owner_id"] == user_id or admin:
        return
    if not row["is_public"]:
        # Do not leak the existence of someone else's private playlist.
        raise ApiError(404, "playlist_not_found", "Плейлист не найден")
    raise ApiError(403, "forbidden", "Это не ваш плейлист")


def update_playlist(
    db: Database, user_id: str, playlist_id: str, payload: PlaylistUpdateIn, *, admin: bool = False
) -> PlaylistDetailOut:
    normalized = normalize_playlist_id(playlist_id)
    changes = payload.model_dump(exclude_unset=True)
    with db.connection() as conn:
        row = _playlist_row(conn, normalized)
        if row is None:
            raise ApiError(404, "playlist_not_found", "Плейлист не найден")
        _assert_can_edit(row, user_id, admin)
        fields: list[str] = []
        params: list[Any] = []
        if "name" in changes and changes["name"] is not None:
            name = " ".join(str(changes["name"]).split())[:100]
            if not name:
                raise ApiError(422, "invalid_name", "Название не может быть пустым")
            fields.append("name = %s")
            params.append(name)
        if "description" in changes and changes["description"] is not None:
            fields.append("description = %s")
            params.append(str(changes["description"]).strip()[:500])
        if "is_public" in changes and changes["is_public"] is not None:
            fields.append("is_public = %s")
            params.append(bool(changes["is_public"]))
        if fields:
            params.append(normalized)
            conn.execute(
                f"update playlists set {', '.join(fields)}, updated_at = now() where id = %s::uuid",
                params,
            )
            conn.commit()
    return get_playlist(db, user_id, normalized, admin=admin)


def delete_playlist(db: Database, user_id: str, playlist_id: str, *, admin: bool = False) -> None:
    normalized = normalize_playlist_id(playlist_id)
    with db.connection() as conn:
        row = _playlist_row(conn, normalized)
        if row is None:
            raise ApiError(404, "playlist_not_found", "Плейлист не найден")
        _assert_can_edit(row, user_id, admin)
        conn.execute("delete from playlists where id = %s::uuid", (normalized,))
        conn.commit()


def add_track(
    db: Database, user_id: str, playlist_id: str, track_id: str, *, admin: bool = False
) -> None:
    normalized = normalize_playlist_id(playlist_id)
    try:
        normalized_track = str(UUID(track_id))
    except (ValueError, AttributeError) as exc:
        raise ApiError(404, "track_not_found", "Трек не найден") from exc
    with db.connection() as conn:
        row = _playlist_row(conn, normalized)
        if row is None:
            raise ApiError(404, "playlist_not_found", "Плейлист не найден")
        _assert_can_edit(row, user_id, admin)
        if row["track_count"] >= MAX_TRACKS:
            raise ApiError(409, "playlist_full", "В плейлисте слишком много треков")
        try:
            conn.execute(
                """
                insert into playlist_tracks (playlist_id, track_id, position)
                values (
                    %s::uuid, %s::uuid,
                    coalesce((
                        select max(position) + 1
                        from playlist_tracks
                        where playlist_id = %s::uuid
                    ), 0)
                )
                on conflict (playlist_id, track_id) do nothing
                """,
                (normalized, normalized_track, normalized),
            )
        except ForeignKeyViolation as exc:
            raise ApiError(404, "track_not_found", "Трек не найден") from exc
        conn.execute("update playlists set updated_at = now() where id = %s::uuid", (normalized,))
        conn.commit()


def _renumber(conn, playlist_id: str) -> None:
    conn.execute(
        """
        with ordered as (
            select track_id, row_number() over (order by position, added_at) - 1 as rn
            from playlist_tracks
            where playlist_id = %s::uuid
        )
        update playlist_tracks pt
        set position = ordered.rn
        from ordered
        where pt.playlist_id = %s::uuid and pt.track_id = ordered.track_id
        """,
        (playlist_id, playlist_id),
    )


def remove_track(
    db: Database, user_id: str, playlist_id: str, track_id: str, *, admin: bool = False
) -> None:
    normalized = normalize_playlist_id(playlist_id)
    try:
        normalized_track = str(UUID(track_id))
    except (ValueError, AttributeError) as exc:
        raise ApiError(404, "track_not_found", "Трек не найден") from exc
    with db.connection() as conn:
        row = _playlist_row(conn, normalized)
        if row is None:
            raise ApiError(404, "playlist_not_found", "Плейлист не найден")
        _assert_can_edit(row, user_id, admin)
        conn.execute(
            "delete from playlist_tracks where playlist_id = %s::uuid and track_id = %s::uuid",
            (normalized, normalized_track),
        )
        _renumber(conn, normalized)
        conn.execute("update playlists set updated_at = now() where id = %s::uuid", (normalized,))
        conn.commit()


def reorder_tracks(
    db: Database,
    user_id: str,
    playlist_id: str,
    track_ids: list[str],
    *,
    admin: bool = False,
) -> None:
    normalized = normalize_playlist_id(playlist_id)
    try:
        normalized_ids = [str(UUID(value)) for value in track_ids]
    except (ValueError, AttributeError) as exc:
        raise ApiError(404, "track_not_found", "Трек не найден") from exc
    if len(set(normalized_ids)) != len(normalized_ids):
        raise ApiError(422, "duplicate_track", "Список треков содержит повторы")
    with db.connection() as conn:
        row = _playlist_row(conn, normalized)
        if row is None:
            raise ApiError(404, "playlist_not_found", "Плейлист не найден")
        _assert_can_edit(row, user_id, admin)
        current = [
            item["track_id"]
            for item in conn.execute(
                "select track_id::text as track_id "
                "from playlist_tracks where playlist_id = %s::uuid",
                (normalized,),
            ).fetchall()
        ]
        if set(current) != set(normalized_ids):
            raise ApiError(409, "playlist_changed", "Состав плейлиста изменился, обновите страницу")
        conn.executemany(
            "update playlist_tracks set position = %s "
            "where playlist_id = %s::uuid and track_id = %s::uuid",
            [(index, normalized, track_id) for index, track_id in enumerate(normalized_ids)],
        )
        conn.execute("update playlists set updated_at = now() where id = %s::uuid", (normalized,))
        conn.commit()
