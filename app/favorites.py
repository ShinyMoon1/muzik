from __future__ import annotations

from psycopg.errors import ForeignKeyViolation

from app.db import Database
from app.errors import ApiError
from app.schemas import FavoriteIdsOut, TrackListOut
from app.tracks import normalize_uuid, track_out


def list_favorites(db: Database, user_id: str, limit: int = 100, offset: int = 0) -> TrackListOut:
    with db.connection() as conn:
        total = conn.execute(
            "select count(*) as count from favorites where user_id = %s::uuid",
            (user_id,),
        ).fetchone()["count"]
        rows = conn.execute(
            """
            select
                t.id::text as id, t.title, t.artist, t.album, t.genre,
                t.release_year, t.duration_ms, t.cover_name, t.cover_mime,
                t.file_name, t.file_size, t.sha256, t.uploaded_by::text as uploaded_by,
                t.created_at
            from favorites f
            join tracks t on t.id = f.track_id
            where f.user_id = %s::uuid
            order by f.created_at desc
            limit %s offset %s
            """,
            (user_id, limit, offset),
        ).fetchall()
    return TrackListOut(
        tracks=[track_out(row) for row in rows],
        total=total,
        limit=limit,
        offset=offset,
    )


def favorite_ids(db: Database, user_id: str) -> FavoriteIdsOut:
    with db.connection() as conn:
        rows = conn.execute(
            "select track_id::text as id from favorites where user_id = %s::uuid",
            (user_id,),
        ).fetchall()
    return FavoriteIdsOut(ids=[row["id"] for row in rows])


def add_favorite(db: Database, user_id: str, track_id: str) -> None:
    normalized = normalize_uuid(track_id)
    with db.connection() as conn:
        exists = conn.execute("select 1 from tracks where id = %s::uuid", (normalized,)).fetchone()
        if not exists:
            raise ApiError(404, "track_not_found", "Трек не найден")
        try:
            conn.execute(
                """
                insert into favorites (user_id, track_id)
                values (%s::uuid, %s::uuid)
                on conflict do nothing
                """,
                (user_id, normalized),
            )
        except ForeignKeyViolation as exc:
            raise ApiError(404, "track_not_found", "Трек не найден") from exc
        conn.commit()


def remove_favorite(db: Database, user_id: str, track_id: str) -> None:
    normalized = normalize_uuid(track_id)
    with db.connection() as conn:
        conn.execute(
            "delete from favorites where user_id = %s::uuid and track_id = %s::uuid",
            (user_id, normalized),
        )
        conn.commit()
