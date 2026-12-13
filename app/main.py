from __future__ import annotations

import logging
import time
from contextlib import asynccontextmanager
from typing import Any

from fastapi import APIRouter, FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.middleware.trustedhost import TrustedHostMiddleware

from app import (
    api_admin,
    api_auth,
    api_history,
    api_library,
    api_playlists,
    api_tracks,
)
from app.auth import LoginLimiter
from app.config import Settings
from app.db import Database
from app.errors import ApiError, error_body
from app.security import SecurityMiddleware
from app.uploads import sweep_stale_uploads

logger = logging.getLogger("muzik")

# Files the SPA fallback is allowed to serve from MUZIK_STATIC_DIR. Anything
# else (configs, backups, dotfiles, source maps for tooling) is a 404, even if
# an operator accidentally points the static dir at the repo root.
_STATIC_SUFFIXES = {
    ".html",
    ".js",
    ".css",
    ".json",
    ".map",
    ".svg",
    ".png",
    ".jpg",
    ".jpeg",
    ".webp",
    ".ico",
    ".woff",
    ".woff2",
    ".txt",
}

_HEALTH_CACHE_SECONDS = 5.0

_BUILD_HINT = """<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><title>muzik</title></head>
<body style="font-family: system-ui; background:#121212; color:#fff; padding:40px">
<h1>muzik</h1>
<p>Фронтенд ещё не собран. Выполните <code>make web-build</code> или запустите Vite:</p>
<pre>cd web &amp;&amp; npm run dev</pre>
</body></html>"""


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or Settings()
    logging.basicConfig(
        level=getattr(logging, settings.log_level.upper(), logging.INFO),
        format="%(asctime)s %(levelname)s %(name)s %(message)s",
    )

    db = Database(settings.database_url)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        settings.ensure_dirs()
        sweep_stale_uploads(settings)
        db.open()
        try:
            db.migrate()
            logger.info("muzik started env=%s data=%s", settings.env, settings.data_path)
            yield
        finally:
            db.close()

    app = FastAPI(
        title="muzik",
        docs_url=None,
        redoc_url=None,
        openapi_url=None,
        lifespan=lifespan,
    )
    app.state.settings = settings
    app.state.db = db
    app.state.login_limiter = LoginLimiter(settings.login_rpm)
    app.state.register_limiter = LoginLimiter(settings.auth_rpm)
    app.state.email_limiter = LoginLimiter(settings.auth_rpm)
    app.state.reset_limiter = LoginLimiter(settings.auth_rpm)

    app.add_middleware(SecurityMiddleware, settings=settings)
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=settings.allowed_host_list)

    @app.exception_handler(ApiError)
    async def api_error_handler(_request: Request, exc: ApiError) -> JSONResponse:
        return JSONResponse(
            error_body(exc.code, exc.message, exc.details),
            status_code=exc.status_code,
            headers=exc.headers,
        )

    @app.exception_handler(RequestValidationError)
    async def validation_error_handler(
        _request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        details = [
            {"type": error.get("type"), "loc": error.get("loc"), "msg": error.get("msg")}
            for error in exc.errors()
        ]
        return JSONResponse(
            error_body("validation_error", "Некорректные данные запроса", details),
            status_code=422,
        )

    @app.exception_handler(StarletteHTTPException)
    async def http_error_handler(_request: Request, exc: StarletteHTTPException) -> JSONResponse:
        code = "not_found" if exc.status_code == 404 else "http_error"
        return JSONResponse(
            error_body(code, str(exc.detail)),
            status_code=exc.status_code,
            headers=getattr(exc, "headers", None),
        )

    @app.exception_handler(Exception)
    async def unhandled_error_handler(_request: Request, exc: Exception) -> JSONResponse:
        logger.exception("unhandled error", exc_info=exc)
        return JSONResponse(
            error_body("internal_error", "Внутренняя ошибка сервера"),
            status_code=500,
        )

    # `-inf` guarantees the first request always probes, even on a machine
    # whose monotonic clock just started.
    health_cache: dict[str, Any] = {"at": float("-inf"), "payload": None, "status": 200}

    @app.api_route("/healthz", methods=["GET", "HEAD"])
    def health() -> JSONResponse:
        # Probe the pool at most once every few seconds so anonymous floods
        # cannot occupy every connection.
        now = time.monotonic()
        if health_cache["payload"] is not None and now - health_cache["at"] < _HEALTH_CACHE_SECONDS:
            return JSONResponse(health_cache["payload"], status_code=health_cache["status"])
        try:
            with db.connection() as conn:
                conn.execute("select 1").fetchone()
        except Exception:
            logger.exception("health check failed")
            health_cache.update(at=now, payload={"status": "down", "db": "down"}, status=503)
            return JSONResponse(health_cache["payload"], status_code=health_cache["status"])
        health_cache.update(at=now, payload={"status": "ok", "db": "ok"}, status=200)
        return JSONResponse(health_cache["payload"], status_code=health_cache["status"])

    api = APIRouter(prefix="/api")
    api.include_router(api_auth.router)
    api.include_router(api_tracks.router)
    api.include_router(api_library.router)
    api.include_router(api_playlists.router)
    api.include_router(api_history.router)
    api.include_router(api_admin.router)
    app.include_router(api)

    @app.api_route("/{full_path:path}", methods=["GET", "HEAD"], include_in_schema=False)
    def spa(full_path: str):
        if full_path == "api" or full_path.startswith("api/"):
            raise ApiError(404, "not_found", "Маршрут не найден")
        if any(part.startswith(".") for part in full_path.split("/") if part):
            raise ApiError(404, "not_found", "Файл не найден")

        static_dir = settings.static_path
        if static_dir.is_dir():
            candidate = (static_dir / full_path).resolve()
            if full_path and candidate.is_file() and candidate.is_relative_to(static_dir):
                if candidate.name == "index.html":
                    raise ApiError(404, "not_found", "Файл не найден")
                if candidate.suffix.lower() not in _STATIC_SUFFIXES:
                    raise ApiError(404, "not_found", "Файл не найден")
                cache = (
                    "public, max-age=31536000, immutable"
                    if full_path.startswith("assets/")
                    else "no-cache"
                )
                return FileResponse(candidate, headers={"Cache-Control": cache})

            index = static_dir / "index.html"
            if index.is_file():
                return FileResponse(index, headers={"Cache-Control": "no-cache"})

        return HTMLResponse(_BUILD_HINT)

    return app
