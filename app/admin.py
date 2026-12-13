from __future__ import annotations

import logging
from typing import Any
from uuid import UUID

from app.db import Database
from app.errors import ApiError
from app.schemas import AdminStatsOut, AdminUserListOut, AdminUserOut, AdminUserUpdateIn

logger = logging.getLogger(__name__)

USER_COLUMNS = """
    u.id::text as id, u.username, u.email, u.email_verified_at, u.display_name,
    u.role, u.blocked_at, u.created_at,
    (select count(*) from tracks t where t.uploaded_by = u.id) as tracks_uploaded,
    (select count(*) from playlists p where p.owner_id = u.id) as playlists
"""


def _user_out(row: dict[str, Any]) -> AdminUserOut:
    return AdminUserOut(
        id=row["id"],
        username=row["username"],
        email=row["email"],
        email_verified=row["email_verified_at"] is not None,
        display_name=row["display_name"] or "",
        role=row["role"],
        blocked=row["blocked_at"] is not None,
        created_at=row["created_at"],
        tracks_uploaded=row["tracks_uploaded"],
        playlists=row["playlists"],
    )


def normalize_user_id(value: str) -> str:
    try:
        return str(UUID(value))
    except (ValueError, AttributeError) as exc:
        raise ApiError(404, "user_not_found", "Пользователь не найден") from exc


def list_users(
    db: Database, *, query: str = "", limit: int = 50, offset: int = 0
) -> AdminUserListOut:
    clauses: list[str] = []
    params: list[Any] = []
    query = query.strip()
    if query:
        clauses.append(
            "(position(lower(%s) in lower(u.username)) > 0 "
            "or position(lower(%s) in lower(coalesce(u.email, ''))) > 0)"
        )
        params.extend([query, query])
    where = f"where {' and '.join(clauses)}" if clauses else ""
    with db.connection() as conn:
        total = conn.execute(f"select count(*) as count from users u {where}", params).fetchone()[
            "count"
        ]
        rows = conn.execute(
            f"""
            select {USER_COLUMNS}
            from users u
            {where}
            order by u.created_at asc
            limit %s offset %s
            """,
            [*params, limit, offset],
        ).fetchall()
    return AdminUserListOut(users=[_user_out(row) for row in rows], total=total)


def update_user(
    db: Database, admin_id: str, user_id: str, payload: AdminUserUpdateIn
) -> AdminUserOut:
    normalized = normalize_user_id(user_id)
    if normalized == admin_id and payload.blocked is True:
        raise ApiError(409, "cannot_block_self", "Нельзя заблокировать собственный аккаунт")

    changes = payload.model_dump(exclude_unset=True)
    with db.connection() as conn:
        row = conn.execute(
            f"select {USER_COLUMNS} from users u where u.id = %s::uuid",
            (normalized,),
        ).fetchone()
        if row is None:
            raise ApiError(404, "user_not_found", "Пользователь не найден")

        role = changes.get("role", row["role"])
        blocked = changes.get("blocked", row["blocked_at"] is not None)
        loses_admin = row["role"] == "admin" and (role != "admin" or blocked)
        if loses_admin:
            # Keep at least one usable administrator at all times.
            conn.execute("select pg_advisory_xact_lock(7482912)")
            others = conn.execute(
                """
                select count(*) as count from users
                where role = 'admin' and blocked_at is null and id <> %s::uuid
                """,
                (normalized,),
            ).fetchone()["count"]
            if others == 0:
                conn.rollback()
                raise ApiError(
                    409,
                    "last_admin",
                    "Нельзя убрать последнего активного администратора",
                )

        fields: list[str] = []
        params: list[Any] = []
        if "role" in changes and changes["role"] is not None:
            fields.append("role = %s")
            params.append(changes["role"])
        if "blocked" in changes and changes["blocked"] is not None:
            fields.append("blocked_at = case when %s then now() else null end")
            params.append(bool(changes["blocked"]))
            if changes["blocked"]:
                # A blocked account must not keep an active session.
                conn.execute("delete from sessions where user_id = %s::uuid", (normalized,))
        if "email_verified" in changes and changes["email_verified"] is not None:
            fields.append(
                "email_verified_at = case when %s then coalesce(email_verified_at, now()) "
                "else null end"
            )
            params.append(bool(changes["email_verified"]))
        if fields:
            params.append(normalized)
            conn.execute(
                f"update users set {', '.join(fields)} where id = %s::uuid",
                params,
            )
        conn.commit()
        updated = conn.execute(
            f"select {USER_COLUMNS} from users u where u.id = %s::uuid",
            (normalized,),
        ).fetchone()
    return _user_out(updated)


def admin_stats(db: Database) -> AdminStatsOut:
    with db.connection() as conn:
        row = conn.execute(
            """
            select
                (select count(*) from users) as users,
                (select count(*) from users where role = 'admin') as admins,
                (select count(*) from users where blocked_at is not null) as blocked,
                (select count(*) from tracks) as tracks,
                (select coalesce(sum(file_size), 0) from tracks) as total_bytes,
                (select count(*) from playlists) as playlists,
                (select count(*) from listening_history
                 where last_played_at >= now() - interval '24 hours') as plays_today
            """
        ).fetchone()
    return AdminStatsOut(
        users=row["users"],
        admins=row["admins"],
        blocked=row["blocked"],
        tracks=row["tracks"],
        total_bytes=int(row["total_bytes"]),
        playlists=row["playlists"],
        plays_today=row["plays_today"],
    )
