from __future__ import annotations

import hashlib
import re
import secrets
import threading
import time
from collections import deque
from datetime import UTC, datetime, timedelta
from typing import Any

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError
from fastapi import Request, Response
from psycopg import Connection
from psycopg.errors import UniqueViolation

from app.config import Settings
from app.errors import ApiError

_hasher = PasswordHasher()
# Verifying this hash for unknown users keeps login latency roughly constant,
# so an attacker cannot enumerate valid usernames by response time.
_DUMMY_HASH = _hasher.hash(secrets.token_urlsafe(32))
_username_re = re.compile(r"^[^\s\x00-\x1f\x7f]{1,64}$")
_email_re = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")

VERIFY_TTL_MINUTES = 24 * 60
RESET_TTL_MINUTES = 60


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password_hash: str, password: str) -> bool:
    try:
        return _hasher.verify(password_hash, password)
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False


def needs_rehash(password_hash: str) -> bool:
    try:
        return _hasher.check_needs_rehash(password_hash)
    except InvalidHashError:
        return False


def validate_username(username: str) -> str:
    username = username.strip()
    if not _username_re.fullmatch(username):
        raise ApiError(422, "invalid_username", "Некорректное имя пользователя")
    return username


def validate_password(password: str) -> str:
    if len(password) < 10:
        raise ApiError(422, "weak_password", "Пароль должен быть не короче 10 символов")
    if len(password) > 256:
        raise ApiError(422, "invalid_password", "Пароль слишком длинный")
    return password


def normalize_email(email: str) -> str:
    value = email.strip().casefold()
    if len(value) > 254 or not _email_re.fullmatch(value):
        raise ApiError(422, "invalid_email", "Некорректный email")
    return value


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def serialize_user(row: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": row["id"],
        "username": row["username"],
        "email": row.get("email"),
        "email_verified": row.get("email_verified_at") is not None,
        "display_name": row.get("display_name") or "",
        "role": row.get("role") or "user",
        "theme": row.get("theme") or "dark",
        "pending_email": row.get("pending_email"),
        "blocked": row.get("blocked_at") is not None,
    }


USER_COLUMNS = """
    id::text as id, username, email, email_verified_at, role, display_name,
    theme, pending_email, blocked_at, created_at
"""


def _is_email_conflict(exc: UniqueViolation) -> bool:
    constraint = getattr(exc.diag, "constraint_name", "") or ""
    return "email" in constraint


def create_user(
    conn: Connection,
    username: str,
    password: str,
    *,
    email: str | None = None,
    role: str = "admin",
    verified: bool = True,
) -> dict:
    username = validate_username(username)
    password = validate_password(password)
    normalized_email = normalize_email(email) if email else None
    try:
        row = conn.execute(
            f"""
            insert into users (
                username, password_hash, email, email_verified_at, role, display_name
            )
            values (%s, %s, %s, %s, %s, %s)
            returning {USER_COLUMNS}
            """,
            (
                username,
                hash_password(password),
                normalized_email,
                datetime.now(UTC) if verified else None,
                role,
                username,
            ),
        ).fetchone()
    except UniqueViolation as exc:
        conn.rollback()
        raise ApiError(
            409,
            "email_taken" if _is_email_conflict(exc) else "username_taken",
            "Этот email уже занят" if _is_email_conflict(exc) else "Такое имя уже занято",
        ) from exc
    if row is None:
        raise ApiError(500, "internal_error", "Не удалось создать пользователя")
    conn.commit()
    return serialize_user(row)


def register_user(
    conn: Connection,
    username: str,
    email: str,
    password: str,
    settings: Settings,
) -> tuple[dict, str | None, bool]:
    """Create an account and return (user, raw_verification_token, verified)."""
    username = validate_username(username)
    normalized_email = normalize_email(email)
    password = validate_password(password)
    verified = not settings.verification_required

    try:
        # Serialize bootstrap so two simultaneous first registrations cannot
        # both become admin.
        conn.execute("select pg_advisory_xact_lock(7482911)")
        first = conn.execute("select count(*) as count from users").fetchone()["count"] == 0
        row = conn.execute(
            f"""
            insert into users (
                username, password_hash, email, email_verified_at, role, display_name
            )
            values (%s, %s, %s, %s, %s, %s)
            returning {USER_COLUMNS}
            """,
            (
                username,
                hash_password(password),
                normalized_email,
                datetime.now(UTC) if verified else None,
                "admin" if first else "user",
                username,
            ),
        ).fetchone()
    except UniqueViolation as exc:
        conn.rollback()
        conflict_email = _is_email_conflict(exc)
        raise ApiError(
            409,
            "email_taken" if conflict_email else "username_taken",
            "Этот email уже занят" if conflict_email else "Такое имя уже занято",
        ) from exc
    if row is None:
        raise ApiError(500, "internal_error", "Не удалось создать пользователя")

    token = (
        None
        if verified
        else issue_token(conn, row["id"], "verify_email", normalized_email, VERIFY_TTL_MINUTES)
    )
    conn.commit()
    return serialize_user(row), token, verified


def issue_token(
    conn: Connection,
    user_id: str,
    kind: str,
    email: str | None,
    ttl_minutes: int,
) -> str:
    token = secrets.token_urlsafe(32)
    conn.execute(
        "delete from auth_tokens where user_id = %s::uuid and kind = %s and used_at is null",
        (user_id, kind),
    )
    conn.execute(
        """
        insert into auth_tokens (token_hash, user_id, kind, email, expires_at)
        values (%s, %s::uuid, %s, %s, %s)
        """,
        (
            hash_token(token),
            user_id,
            kind,
            email,
            datetime.now(UTC) + timedelta(minutes=ttl_minutes),
        ),
    )
    return token


def consume_token(conn: Connection, token: str, kind: str) -> dict | None:
    return conn.execute(
        """
        update auth_tokens
        set used_at = now()
        where token_hash = %s and kind = %s and used_at is null and expires_at > now()
        returning user_id::text as user_id, email
        """,
        (hash_token(token), kind),
    ).fetchone()


def set_password(conn: Connection, username: str, password: str) -> dict:
    password = validate_password(password)
    row = conn.execute(
        f"""
        update users set password_hash = %s
        where lower(username) = lower(%s)
        returning {USER_COLUMNS}
        """,
        (hash_password(password), username.strip()),
    ).fetchone()
    if row is None:
        raise ApiError(404, "user_not_found", "Пользователь не найден")
    # Changing a password must revoke every existing session for that account.
    conn.execute("delete from sessions where user_id = %s::uuid", (row["id"],))
    conn.execute("delete from auth_tokens where user_id = %s::uuid", (row["id"],))
    conn.commit()
    return serialize_user(row)


def authenticate(
    conn: Connection, identifier: str, password: str, settings: Settings
) -> dict | None:
    row = conn.execute(
        f"""
        select {USER_COLUMNS}, password_hash
        from users
        where lower(username) = lower(%s)
           or (email is not null and lower(email) = lower(%s))
        """,
        (identifier.strip(), identifier.strip()),
    ).fetchone()
    if row is None:
        verify_password(_DUMMY_HASH, password)
        return None
    if not verify_password(row["password_hash"], password):
        return None
    if needs_rehash(row["password_hash"]):
        conn.execute(
            """
            update users set password_hash = %s
            where id = %s::uuid and password_hash = %s
            """,
            (hash_password(password), row["id"], row["password_hash"]),
        )
        conn.commit()
    if row["blocked_at"] is not None:
        raise ApiError(403, "account_blocked", "Аккаунт заблокирован администратором")
    if row["email_verified_at"] is None and settings.verification_required:
        raise ApiError(
            403,
            "email_not_verified",
            "Подтвердите email, чтобы войти. Проверьте письмо или запросите новое",
        )
    return serialize_user(row)


def session_user(conn: Connection, token: str) -> dict | None:
    row = conn.execute(
        f"""
        select {USER_COLUMNS.replace("created_at", "u.created_at")}
        from sessions s
        join users u on u.id = s.user_id
        where s.token_hash = %s and s.expires_at > now()
        """,
        (hash_token(token),),
    ).fetchone()
    return serialize_user(row) if row else None


def delete_session(conn: Connection, token: str) -> None:
    conn.execute("delete from sessions where token_hash = %s", (hash_token(token),))
    conn.commit()


def delete_all_sessions(conn: Connection, user_id: str) -> None:
    conn.execute("delete from sessions where user_id = %s::uuid", (user_id,))
    conn.commit()


def create_session(conn: Connection, user_id: str, settings: Settings) -> str:
    token = secrets.token_urlsafe(32)
    expires_at = datetime.now(UTC) + timedelta(days=settings.session_days)
    conn.execute("delete from sessions where expires_at <= now()")
    conn.execute(
        """
        insert into sessions (token_hash, user_id, expires_at)
        values (%s, %s::uuid, %s)
        """,
        (hash_token(token), user_id, expires_at),
    )
    conn.commit()
    return token


def set_session_cookie(response: Response, token: str, settings: Settings) -> None:
    response.set_cookie(
        key=settings.session_cookie_name,
        value=token,
        max_age=settings.session_days * 86_400,
        httponly=True,
        secure=settings.secure_cookies,
        samesite="lax",
        path="/",
    )


def clear_session_cookie(response: Response, settings: Settings) -> None:
    response.delete_cookie(
        key=settings.session_cookie_name,
        httponly=True,
        secure=settings.secure_cookies,
        samesite="lax",
        path="/",
    )


def update_profile(
    conn: Connection,
    user_id: str,
    *,
    display_name: str | None,
    theme: str | None,
) -> dict:
    fields: list[str] = []
    params: list[Any] = []
    if display_name is not None:
        fields.append("display_name = %s")
        params.append(" ".join(display_name.split())[:80])
    if theme is not None:
        fields.append("theme = %s")
        params.append(theme)
    if fields:
        params.append(user_id)
        row = conn.execute(
            f"update users set {', '.join(fields)} where id = %s::uuid returning {USER_COLUMNS}",
            params,
        ).fetchone()
        conn.commit()
    else:
        row = conn.execute(
            f"select {USER_COLUMNS} from users where id = %s::uuid", (user_id,)
        ).fetchone()
    if row is None:
        raise ApiError(404, "user_not_found", "Пользователь не найден")
    return serialize_user(row)


def change_password(
    conn: Connection,
    user_id: str,
    current_password: str,
    new_password: str,
    keep_token: str | None,
) -> None:
    new_password = validate_password(new_password)
    row = conn.execute("select password_hash from users where id = %s::uuid", (user_id,)).fetchone()
    if row is None or not verify_password(row["password_hash"], current_password):
        raise ApiError(403, "invalid_password", "Текущий пароль неверен")
    conn.execute(
        "update users set password_hash = %s where id = %s::uuid",
        (hash_password(new_password), user_id),
    )
    if keep_token:
        conn.execute(
            "delete from sessions where user_id = %s::uuid and token_hash <> %s",
            (user_id, hash_token(keep_token)),
        )
    else:
        conn.execute("delete from sessions where user_id = %s::uuid", (user_id,))
    conn.execute("delete from auth_tokens where user_id = %s::uuid", (user_id,))
    conn.commit()


def request_email_change(
    conn: Connection, user_id: str, password: str, new_email: str, settings: Settings
) -> tuple[str, str, bool]:
    normalized = normalize_email(new_email)
    row = conn.execute(
        "select password_hash, email from users where id = %s::uuid", (user_id,)
    ).fetchone()
    if row is None or not verify_password(row["password_hash"], password):
        raise ApiError(403, "invalid_password", "Пароль неверен")
    conflict = conn.execute(
        """
        select 1 from users
        where id <> %s::uuid
          and (lower(email) = %s or lower(pending_email) = %s)
        """,
        (user_id, normalized, normalized),
    ).fetchone()
    if conflict is not None:
        raise ApiError(409, "email_taken", "Этот email уже занят")

    if not settings.verification_required:
        conn.execute(
            """
            update users set email = %s, email_verified_at = now(), pending_email = null
            where id = %s::uuid
            """,
            (normalized, user_id),
        )
        conn.execute(
            "delete from auth_tokens where user_id = %s::uuid and kind = 'change_email'",
            (user_id,),
        )
        conn.commit()
        return "", normalized, False

    conn.execute("update users set pending_email = %s where id = %s::uuid", (normalized, user_id))
    token = issue_token(conn, user_id, "change_email", normalized, VERIFY_TTL_MINUTES)
    conn.commit()
    return token, normalized, True


def confirm_email(conn: Connection, token: str) -> dict:
    consumed = consume_token(conn, token, "verify_email")
    kind = "verify_email"
    if consumed is None:
        consumed = consume_token(conn, token, "change_email")
        kind = "change_email"
    if consumed is None:
        conn.rollback()
        raise ApiError(400, "invalid_token", "Ссылка недействительна или истекла")

    if kind == "change_email":
        email = consumed.get("email")
        if not email:
            conn.rollback()
            raise ApiError(400, "invalid_token", "Ссылка недействительна")
        row = conn.execute(
            f"""
            update users
            set email = %s, email_verified_at = now(), pending_email = null
            where id = %s::uuid
            returning {USER_COLUMNS}
            """,
            (email, consumed["user_id"]),
        ).fetchone()
    else:
        row = conn.execute(
            f"""
            update users set email_verified_at = now()
            where id = %s::uuid
            returning {USER_COLUMNS}
            """,
            (consumed["user_id"],),
        ).fetchone()
    conn.execute(
        "delete from auth_tokens where user_id = %s::uuid and kind = %s",
        (consumed["user_id"], kind),
    )
    conn.commit()
    if row is None:
        raise ApiError(400, "invalid_token", "Ссылка недействительна")
    return serialize_user(row)


def resend_verification(conn: Connection, email: str) -> tuple[dict, str] | None:
    normalized = normalize_email(email)
    row = conn.execute(
        f"""
        select {USER_COLUMNS}
        from users
        where lower(email) = %s and email_verified_at is null and blocked_at is null
        """,
        (normalized,),
    ).fetchone()
    if row is None:
        return None
    token = issue_token(conn, row["id"], "verify_email", normalized, VERIFY_TTL_MINUTES)
    conn.commit()
    return serialize_user(row), token


def request_password_reset(conn: Connection, email: str) -> tuple[dict, str] | None:
    normalized = normalize_email(email)
    row = conn.execute(
        f"select {USER_COLUMNS} from users where lower(email) = %s and blocked_at is null",
        (normalized,),
    ).fetchone()
    if row is None:
        return None
    token = issue_token(conn, row["id"], "reset_password", normalized, RESET_TTL_MINUTES)
    conn.commit()
    return serialize_user(row), token


def reset_password(conn: Connection, token: str, password: str) -> dict:
    password = validate_password(password)
    consumed = consume_token(conn, token, "reset_password")
    if consumed is None:
        conn.rollback()
        raise ApiError(400, "invalid_token", "Ссылка недействительна или истекла")
    row = conn.execute(
        f"""
        update users
        set password_hash = %s, email_verified_at = coalesce(email_verified_at, now())
        where id = %s::uuid
        returning {USER_COLUMNS}
        """,
        (hash_password(password), consumed["user_id"]),
    ).fetchone()
    conn.execute("delete from sessions where user_id = %s::uuid", (consumed["user_id"],))
    conn.execute("delete from auth_tokens where user_id = %s::uuid", (consumed["user_id"],))
    conn.commit()
    if row is None:
        raise ApiError(400, "invalid_token", "Ссылка недействительна")
    return serialize_user(row)


class LoginLimiter:
    """Small in-memory limiter for authentication endpoints.

    The app runs as a single uvicorn worker, so process-local state is enough.
    Keys are bounded to keep unauthenticated traffic from growing the map
    without limit.
    """

    MAX_KEYS = 10_000

    def __init__(self, per_minute: int) -> None:
        self.per_minute = per_minute
        self._attempts: dict[str, deque[float]] = {}
        self._lock = threading.Lock()

    def allow(self, *keys: str) -> bool:
        now = time.monotonic()
        cutoff = now - 60.0
        with self._lock:
            self._prune(cutoff)
            if len(self._attempts) >= self.MAX_KEYS:
                self._attempts.pop(next(iter(self._attempts)), None)
            buckets: list[deque[float]] = []
            for key in keys:
                bucket = self._attempts.setdefault(key, deque())
                while bucket and bucket[0] < cutoff:
                    bucket.popleft()
                if len(bucket) >= self.per_minute:
                    return False
                buckets.append(bucket)
            for bucket in buckets:
                bucket.append(now)
            return True

    def reset(self, *keys: str) -> None:
        with self._lock:
            for key in keys:
                self._attempts.pop(key, None)

    def _prune(self, cutoff: float) -> None:
        stale = [key for key, bucket in self._attempts.items() if not bucket or bucket[-1] < cutoff]
        for key in stale:
            del self._attempts[key]


def client_ip(request: Request) -> str:
    if request.client is None:
        return "unknown"
    return request.client.host
