from __future__ import annotations

import hashlib
import re
import secrets
import threading
import time
from collections import deque
from datetime import UTC, datetime, timedelta

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError
from fastapi import Request, Response
from psycopg import Connection
from psycopg.errors import UniqueViolation

from app.config import Settings
from app.errors import ApiError

_hasher = PasswordHasher()
_username_re = re.compile(r"^[^\s\x00-\x1f\x7f]{1,64}$")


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


def create_user(conn: Connection, username: str, password: str) -> dict:
    username = validate_username(username)
    password = validate_password(password)
    try:
        row = conn.execute(
            """
            insert into users (username, password_hash)
            values (%s, %s)
            returning id::text as id, username, created_at
            """,
            (username, hash_password(password)),
        ).fetchone()
    except UniqueViolation as exc:
        raise ApiError(409, "username_taken", "Такое имя уже занято") from exc
    if row is None:
        raise ApiError(500, "internal_error", "Не удалось создать пользователя")
    conn.commit()
    return row


def set_password(conn: Connection, username: str, password: str) -> dict:
    password = validate_password(password)
    row = conn.execute(
        """
        update users set password_hash = %s
        where lower(username) = lower(%s)
        returning id::text as id, username
        """,
        (hash_password(password), username.strip()),
    ).fetchone()
    if row is None:
        raise ApiError(404, "user_not_found", "Пользователь не найден")
    conn.commit()
    return row


def authenticate(conn: Connection, username: str, password: str) -> dict | None:
    row = conn.execute(
        """
        select id::text as id, username, password_hash
        from users where lower(username) = lower(%s)
        """,
        (username.strip(),),
    ).fetchone()
    if row is None:
        return None
    if not verify_password(row["password_hash"], password):
        return None
    if needs_rehash(row["password_hash"]):
        conn.execute(
            "update users set password_hash = %s where id = %s::uuid",
            (hash_password(password), row["id"]),
        )
        conn.commit()
    return {"id": row["id"], "username": row["username"]}


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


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


def session_user(conn: Connection, token: str) -> dict | None:
    row = conn.execute(
        """
        select u.id::text as id, u.username
        from sessions s
        join users u on u.id = s.user_id
        where s.token_hash = %s and s.expires_at > now()
        """,
        (hash_token(token),),
    ).fetchone()
    return row


def delete_session(conn: Connection, token: str) -> None:
    conn.execute("delete from sessions where token_hash = %s", (hash_token(token),))
    conn.commit()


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


class LoginLimiter:
    """Small in-memory limiter for the login endpoint.

    The app runs as a single uvicorn worker, so process-local state is enough.
    """

    def __init__(self, per_minute: int) -> None:
        self.per_minute = per_minute
        self._attempts: dict[str, deque[float]] = {}
        self._lock = threading.Lock()

    def allow(self, key: str) -> bool:
        now = time.monotonic()
        cutoff = now - 60.0
        with self._lock:
            bucket = self._attempts.setdefault(key, deque())
            while bucket and bucket[0] < cutoff:
                bucket.popleft()
            if len(bucket) >= self.per_minute:
                return False
            bucket.append(now)
            return True

    def reset(self, key: str) -> None:
        with self._lock:
            self._attempts.pop(key, None)


def client_ip(request: Request) -> str:
    if request.client is None:
        return "unknown"
    return request.client.host
