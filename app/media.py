from __future__ import annotations

import os
import stat
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

import anyio
from fastapi.responses import FileResponse
from starlette.types import Receive, Scope, Send

from app.config import Settings
from app.db import Database
from app.errors import ApiError
from app.tracks import get_track_row


class PinnedFileResponse(FileResponse):
    """FileResponse backed by a file descriptor opened before the response.

    Starlette stats and opens the path while sending the response. A track
    deleted in that window would otherwise produce a 500 or a truncated body.
    Keeping the inode open makes an in-flight stream immune to the unlink;
    requests that arrive after deletion still get a clean 404 before headers.
    """

    def __init__(
        self,
        path: Path,
        handle: Any,
        stat_result: os.stat_result,
        **kwargs: Any,
    ) -> None:
        super().__init__(path, stat_result=stat_result, **kwargs)
        self._handle = handle

    @asynccontextmanager
    async def _open_file(self) -> AsyncIterator[Any]:
        yield anyio.wrap_file(self._handle)

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        try:
            await super().__call__(scope, receive, send)
        finally:
            self._handle.close()


def _open_media(base: Path, name: str) -> tuple[Path, Any, os.stat_result]:
    base = base.resolve()
    path = (base / name).resolve()
    if not path.is_relative_to(base):
        raise ApiError(404, "media_not_found", "Файл не найден")

    try:
        handle = path.open("rb")
    except OSError:
        raise ApiError(404, "media_not_found", "Файл не найден") from None

    try:
        stat_result = os.fstat(handle.fileno())
        if not stat.S_ISREG(stat_result.st_mode):
            raise ApiError(404, "media_not_found", "Файл не найден")
    except Exception:
        handle.close()
        raise
    return path, handle, stat_result


def _media_response(
    base: Path,
    name: str,
    *,
    media_type: str,
    cache_control: str,
) -> PinnedFileResponse:
    path, handle, stat_result = _open_media(base, name)
    try:
        return PinnedFileResponse(
            path,
            handle,
            stat_result,
            media_type=media_type,
            content_disposition_type="inline",
            headers={"Cache-Control": cache_control},
        )
    except Exception:
        handle.close()
        raise


def stream_track(db: Database, settings: Settings, track_id: str) -> FileResponse:
    row = get_track_row(db, track_id)
    return _media_response(
        settings.tracks_path,
        row["file_name"],
        media_type="audio/mpeg",
        cache_control="private, max-age=3600",
    )


def cover_track(db: Database, settings: Settings, track_id: str) -> FileResponse:
    row = get_track_row(db, track_id)
    if not row.get("cover_name"):
        raise ApiError(404, "cover_not_found", "У трека нет обложки")
    return _media_response(
        settings.covers_path,
        row["cover_name"],
        media_type=row.get("cover_mime") or "image/jpeg",
        cache_control="private, max-age=86400",
    )
