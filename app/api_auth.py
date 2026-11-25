from __future__ import annotations

from fastapi import APIRouter, Depends, Request, Response

from app.auth import (
    authenticate,
    clear_session_cookie,
    client_ip,
    create_session,
    delete_session,
    set_session_cookie,
)
from app.deps import require_user
from app.errors import ApiError
from app.schemas import LoginIn

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/login")
def login(payload: LoginIn, request: Request, response: Response) -> dict:
    settings = request.app.state.settings
    limiter = request.app.state.login_limiter
    key = client_ip(request)
    if not limiter.allow(key):
        raise ApiError(
            429,
            "too_many_attempts",
            "Слишком много попыток входа. Попробуйте через минуту",
            headers={"Retry-After": "60"},
        )

    db = request.app.state.db
    with db.connection() as conn:
        user = authenticate(conn, payload.username, payload.password)
        if user is None:
            raise ApiError(401, "invalid_credentials", "Неверное имя или пароль")
        token = create_session(conn, user["id"], settings)

    limiter.reset(key)
    set_session_cookie(response, token, settings)
    return {"user": user}


@router.post("/logout", status_code=204)
def logout(request: Request) -> Response:
    settings = request.app.state.settings
    token = request.cookies.get(settings.session_cookie_name)
    if token:
        with request.app.state.db.connection() as conn:
            delete_session(conn, token)
    response = Response(status_code=204)
    clear_session_cookie(response, settings)
    return response


@router.get("/me")
def me(user: dict = Depends(require_user)) -> dict:
    return {"user": user}
