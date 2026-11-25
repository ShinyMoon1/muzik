from __future__ import annotations

from fastapi import Request

from app.auth import session_user
from app.db import Database
from app.errors import ApiError


def get_db(request: Request) -> Database:
    return request.app.state.db


def require_user(request: Request) -> dict:
    token = request.cookies.get(request.app.state.settings.session_cookie_name)
    if not token:
        raise ApiError(401, "unauthorized", "Требуется вход")
    db: Database = request.app.state.db
    with db.connection() as conn:
        user = session_user(conn, token)
    if user is None:
        raise ApiError(401, "session_expired", "Сессия истекла, войдите заново")
    request.state.user = user
    return user
