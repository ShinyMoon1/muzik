from __future__ import annotations

import logging

from fastapi import APIRouter, Depends, Request, Response

from app import emails
from app.auth import (
    authenticate,
    change_password,
    clear_session_cookie,
    client_ip,
    confirm_email,
    create_session,
    delete_all_sessions,
    delete_session,
    register_user,
    request_email_change,
    request_password_reset,
    resend_verification,
    reset_password,
    set_session_cookie,
)
from app.auth import (
    update_profile as update_profile_service,
)
from app.deps import require_user
from app.errors import ApiError
from app.schemas import (
    ChangeEmailIn,
    ChangePasswordIn,
    EmailIn,
    LoginIn,
    ProfileUpdateIn,
    RegisterIn,
    ResetPasswordIn,
    TokenIn,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/auth", tags=["auth"])


def _too_many() -> ApiError:
    return ApiError(
        429,
        "too_many_attempts",
        "Слишком много попыток. Попробуйте через минуту",
        headers={"Retry-After": "60"},
    )


def _check(limiter, *keys: str) -> None:
    if not limiter.allow(*keys):
        raise _too_many()


@router.post("/register", status_code=201)
def register(payload: RegisterIn, request: Request, response: Response) -> dict:
    settings = request.app.state.settings
    if not settings.registration_enabled:
        raise ApiError(403, "registration_disabled", "Регистрация закрыта")
    _check(
        request.app.state.register_limiter,
        f"ip:{client_ip(request)}",
        f"email:{payload.email.strip().casefold()}",
    )

    with request.app.state.db.connection() as conn:
        user, token, verified = register_user(
            conn, payload.username, payload.email, payload.password, settings
        )
        if verified:
            session_token = create_session(conn, user["id"], settings)
    if token:
        emails.send_verification(settings, user["email"], token)
    if verified:
        set_session_cookie(response, session_token, settings)
    return {"user": user, "verification_required": not verified}


@router.post("/verify-email")
def verify_email(payload: TokenIn, request: Request, response: Response) -> dict:
    settings = request.app.state.settings
    with request.app.state.db.connection() as conn:
        user = confirm_email(conn, payload.token)
        session_token = create_session(conn, user["id"], settings)
    set_session_cookie(response, session_token, settings)
    return {"user": user}


@router.post("/resend-verification", status_code=202)
def resend(payload: EmailIn, request: Request) -> Response:
    settings = request.app.state.settings
    _check(
        request.app.state.email_limiter,
        f"ip:{client_ip(request)}",
        f"email:{payload.email.strip().casefold()}",
    )
    with request.app.state.db.connection() as conn:
        result = resend_verification(conn, payload.email)
    if result is not None:
        user, token = result
        emails.send_verification(settings, user["email"] or payload.email, token)
    # Never reveal whether an address exists.
    return Response(status_code=202)


@router.post("/forgot-password", status_code=202)
def forgot_password(payload: EmailIn, request: Request) -> Response:
    settings = request.app.state.settings
    _check(
        request.app.state.email_limiter,
        f"ip:{client_ip(request)}",
        f"email:{payload.email.strip().casefold()}",
    )
    with request.app.state.db.connection() as conn:
        result = request_password_reset(conn, payload.email)
    if result is not None:
        user, token = result
        emails.send_password_reset(settings, user["email"] or payload.email, token)
    return Response(status_code=202)


@router.post("/reset-password", status_code=204)
def reset_password_endpoint(payload: ResetPasswordIn, request: Request) -> Response:
    _check(request.app.state.reset_limiter, f"ip:{client_ip(request)}")
    with request.app.state.db.connection() as conn:
        reset_password(conn, payload.token, payload.password)
    return Response(status_code=204)


@router.post("/login")
def login(payload: LoginIn, request: Request, response: Response) -> dict:
    settings = request.app.state.settings
    limiter = request.app.state.login_limiter
    ip_key = f"ip:{client_ip(request)}"
    user_key = f"user:{payload.username.strip().casefold()}"
    _check(limiter, ip_key, user_key)

    with request.app.state.db.connection() as conn:
        user = authenticate(conn, payload.username, payload.password, settings)
        if user is None:
            raise ApiError(401, "invalid_credentials", "Неверное имя или пароль")
        token = create_session(conn, user["id"], settings)

    limiter.reset(ip_key, user_key)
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


@router.post("/logout-all", status_code=204)
def logout_all(request: Request, user: dict = Depends(require_user)) -> Response:
    settings = request.app.state.settings
    with request.app.state.db.connection() as conn:
        delete_all_sessions(conn, user["id"])
    response = Response(status_code=204)
    clear_session_cookie(response, settings)
    return response


@router.get("/me")
def me(user: dict = Depends(require_user)) -> dict:
    return {"user": user}


# Profile routes live under /auth/profile so the auth body cap and Origin
# checks apply to password/email changes as well.
@router.patch("/profile")
def update_profile(
    payload: ProfileUpdateIn,
    request: Request,
    user: dict = Depends(require_user),
) -> dict:
    with request.app.state.db.connection() as conn:
        updated = update_profile_service(
            conn, user["id"], display_name=payload.display_name, theme=payload.theme
        )
    return {"user": updated}


@router.post("/profile/password", status_code=204)
def profile_password(
    payload: ChangePasswordIn,
    request: Request,
    user: dict = Depends(require_user),
) -> Response:
    settings = request.app.state.settings
    token = request.cookies.get(settings.session_cookie_name)
    with request.app.state.db.connection() as conn:
        change_password(
            conn,
            user["id"],
            payload.current_password,
            payload.new_password,
            keep_token=token,
        )
    return Response(status_code=204)


@router.post("/profile/email", status_code=202)
def profile_email(
    payload: ChangeEmailIn,
    request: Request,
    user: dict = Depends(require_user),
) -> dict:
    settings = request.app.state.settings
    _check(
        request.app.state.email_limiter,
        f"ip:{client_ip(request)}",
        f"user:{user['id']}",
    )
    with request.app.state.db.connection() as conn:
        token, email, verification_required = request_email_change(
            conn, user["id"], payload.password, payload.email, settings
        )
    if verification_required:
        emails.send_verification(settings, email, token, changing=True)
    return {"email": email, "verification_required": verification_required}
