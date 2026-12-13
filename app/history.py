from __future__ import annotations

from uuid import UUID

from psycopg.errors import ForeignKeyViolation

from app.db import Database
from app.errors import ApiError
from app.schemas import HistoryItemOut, HistoryListOut, TrackListOut
from app.tracks import track_out

HISTORY_TRACK_COLUMNS = """
    t.id::text as id, t.title, t.artist, t.album, t.genre, t.release_year,
    t.duration_ms, t.cover_name, t.cover_mime, t.file_name, t.file_size,
    t.sha256, t.uploaded_by::text as uploaded_by, t.created_at
"""


def _track_uuid(track_id: str) -> str:
    try:
        return str(UUID(track_id))
    except (ValueError, AttributeError) as exc:
        raise ApiError(404, "track_not_found", "Трек не найден") from exc


def record_play(db: Database, user_id: str, track_id: str) -> None:
    normalized = _track_uuid(track_id)
    with db.connection() as conn:
        try:
            conn.execute(
                """
                insert into listening_history (user_id, track_id)
                values (%s::uuid, %s::uuid)
                on conflict (user_id, track_id) do update
                set last_played_at = now(), play_count = listening_history.play_count + 1
                where listening_history.last_played_at < now() - interval '60 seconds'
                """,
                (user_id, normalized),
            )
        except ForeignKeyViolation as exc:
            conn.rollback()
            raise ApiError(404, "track_not_found", "Трек не найден") from exc
        conn.commit()


def list_history(db: Database, user_id: str, limit: int, offset: int) -> HistoryListOut:
    with db.connection() as conn:
        total = conn.execute(
            "select count(*) as count from listening_history where user_id = %s::uuid",
            (user_id,),
        ).fetchone()["count"]
        rows = conn.execute(
            f"""
            select {HISTORY_TRACK_COLUMNS},
                   h.last_played_at, h.play_count
            from listening_history h
            join tracks t on t.id = h.track_id
            where h.user_id = %s::uuid
            order by h.last_played_at desc
            limit %s offset %s
            """,
            (user_id, limit, offset),
        ).fetchall()
    return HistoryListOut(
        items=[
            HistoryItemOut(
                track=track_out(row),
                last_played_at=row["last_played_at"],
                play_count=row["play_count"],
            )
            for row in rows
        ],
        total=total,
    )


def clear_history(db: Database, user_id: str) -> None:
    with db.connection() as conn:
        conn.execute("delete from listening_history where user_id = %s::uuid", (user_id,))
        conn.commit()


def recommendations(db: Database, user_id: str, limit: int) -> TrackListOut:
    with db.connection() as conn:
        genres = [
            row["genre"]
            for row in conn.execute(
                """
                select genre, count(*) as weight from (
                    select t.genre
                    from favorites f join tracks t on t.id = f.track_id
                    where f.user_id = %s::uuid and t.genre <> ''
                    union all
                    select t.genre
                    from listening_history h join tracks t on t.id = h.track_id
                    where h.user_id = %s::uuid and t.genre <> ''
                ) taste
                group by genre
                order by weight desc, lower(genre)
                limit 6
                """,
                (user_id, user_id),
            ).fetchall()
        ]
        artists = [
            row["artist"]
            for row in conn.execute(
                """
                select artist, count(*) as weight from (
                    select t.artist
                    from favorites f join tracks t on t.id = f.track_id
                    where f.user_id = %s::uuid and t.artist <> ''
                    union all
                    select t.artist
                    from listening_history h join tracks t on t.id = h.track_id
                    where h.user_id = %s::uuid and t.artist <> ''
                ) taste
                group by artist
                order by weight desc, lower(artist)
                limit 6
                """,
                (user_id, user_id),
            ).fetchall()
        ]
        rows = conn.execute(
            f"""
            select {HISTORY_TRACK_COLUMNS}
            from tracks t
            where not exists (
                select 1 from favorites f
                where f.user_id = %s::uuid and f.track_id = t.id
            )
            and not exists (
                select 1 from listening_history h
                where h.user_id = %s::uuid and h.track_id = t.id
            )
            order by
                (case when lower(t.genre) = any(%s::text[]) then 3 else 0 end) +
                (case when lower(t.artist) = any(%s::text[]) then 2 else 0 end) desc,
                t.created_at desc
            limit %s
            """,
            (
                user_id,
                user_id,
                [genre.casefold() for genre in genres],
                [artist.casefold() for artist in artists],
                limit,
            ),
        ).fetchall()
    return TrackListOut(
        tracks=[track_out(row) for row in rows],
        total=len(rows),
        limit=limit,
        offset=0,
    )
