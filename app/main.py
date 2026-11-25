from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import APIRouter, FastAPI, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.middleware.trustedhost import TrustedHostMiddleware

from app import api_auth, api_library, api_tracks
from app.auth import LoginLimiter
from app.config import Settings
from app.db import Database
from app.errors import ApiError, error_body
from app.security import SecurityMiddleware

logger = logging.getLogger("muzik")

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
        return JSONResponse(
            error_body(
                "validation_error",
                "Некорректные данные запроса",
                jsonable_encoder(exc.errors()),
            ),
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

    @app.get("/healthz")
    def health() -> JSONResponse:
        try:
            with db.connection() as conn:
                conn.execute("select 1").fetchone()
        except Exception:
            logger.exception("health check failed")
            return JSONResponse({"status": "down", "db": "down"}, status_code=503)
        return JSONResponse({"status": "ok", "db": "ok"})

    api = APIRouter(prefix="/api")
    api.include_router(api_auth.router)
    api.include_router(api_tracks.router)
    api.include_router(api_library.router)
    app.include_router(api)

    @app.get("/{full_path:path}", include_in_schema=False)
    def spa(full_path: str):
        if full_path == "api" or full_path.startswith("api/"):
            raise ApiError(404, "not_found", "Маршрут не найден")

        static_dir = settings.static_path
        if static_dir.is_dir():
            candidate = (static_dir / full_path).resolve()
            if (
                full_path
                and candidate.is_file()
                and candidate.is_relative_to(static_dir)
                and candidate.name != "index.html"
            ):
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
