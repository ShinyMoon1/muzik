from __future__ import annotations

from starlette.datastructures import Headers, MutableHeaders
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.config import Settings
from app.errors import error_body

_UNSAFE_METHODS = {"POST", "PUT", "PATCH", "DELETE"}
_AUTH_BODY_LIMIT = 64 * 1024


class SecurityMiddleware:
    """Adds security headers and rejects cross-origin state-changing requests.

    Browser sessions use SameSite=Lax cookies. The Origin check is a second
    layer and is enforced in production only (Vite dev server has a different
    origin during local development). Auth routes also get a hard body cap so
    an unauthenticated client cannot make the worker buffer an unbounded body.
    """

    def __init__(self, app: ASGIApp, settings: Settings) -> None:
        self.app = app
        self.settings = settings
        self.csp = (
            "default-src 'self'; "
            "img-src 'self' data:; "
            "media-src 'self'; "
            "style-src 'self' 'unsafe-inline'; "
            "script-src 'self'; "
            "connect-src 'self'; "
            "font-src 'self'; "
            "object-src 'none'; "
            "base-uri 'self'; "
            "frame-ancestors 'none'"
        )

    async def _reject(
        self, scope: Scope, receive: Receive, send: Send, response: JSONResponse
    ) -> None:
        await response(scope, receive, send)

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        headers = Headers(scope=scope)
        path = scope.get("path", "")
        if self.settings.is_prod and scope["method"] in _UNSAFE_METHODS:
            origin = headers.get("origin")
            if origin != self.settings.public_origin:
                await self._reject(
                    scope,
                    receive,
                    send,
                    JSONResponse(
                        error_body("bad_origin", "Запрос с недопустимого источника"),
                        status_code=403,
                    ),
                )
                return

        if path.startswith("/api/auth/"):
            raw_length = headers.get("content-length")
            if raw_length:
                try:
                    too_large = int(raw_length) > _AUTH_BODY_LIMIT
                except ValueError:
                    too_large = False
                if too_large:
                    await self._reject(
                        scope,
                        receive,
                        send,
                        JSONResponse(
                            error_body("payload_too_large", "Слишком большое тело запроса"),
                            status_code=413,
                        ),
                    )
                    return

            parts: list[bytes] = []
            total = 0
            while True:
                message = await receive()
                if message["type"] == "http.disconnect":
                    return
                if message["type"] != "http.request":
                    continue
                chunk = message.get("body", b"")
                total += len(chunk)
                if total > _AUTH_BODY_LIMIT:
                    await self._reject(
                        scope,
                        receive,
                        send,
                        JSONResponse(
                            error_body("payload_too_large", "Слишком большое тело запроса"),
                            status_code=413,
                        ),
                    )
                    return
                parts.append(chunk)
                if not message.get("more_body"):
                    break
            body = b"".join(parts)

            async def replay() -> dict:
                return {"type": "http.request", "body": body, "more_body": False}

            receive = replay

        async def send_with_headers(message: Message) -> None:
            if message["type"] == "http.response.start":
                headers = MutableHeaders(scope=message)
                headers.setdefault("X-Content-Type-Options", "nosniff")
                headers.setdefault("X-Frame-Options", "DENY")
                headers.setdefault("Referrer-Policy", "no-referrer")
                headers.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
                if self.settings.is_prod:
                    headers.setdefault("Content-Security-Policy", self.csp)
                    headers.setdefault(
                        "Strict-Transport-Security", "max-age=31536000; includeSubDomains"
                    )
            await send(message)

        await self.app(scope, receive, send_with_headers)
