from __future__ import annotations

from pathlib import Path

from fastapi.responses import FileResponse

from app.config import Settings
from app.db import Database
from app.errors import ApiError
from app.tracks import get_track_row


def _safe_media_path(base: Path, name: str) -> Path:
    base = base.resolve()
    path = (base / name).resolve()
    if not path.is_relative_to(base) or not path.is_file():
        raise ApiError(404, "media_not_found", "Файл не найден")
    return path


def stream_track(db: Database, settings: Settings, track_id: str) -> FileResponse:
    row = get_track_row(db, track_id)
    path = _safe_media_path(settings.tracks_path, row["file_name"])
    return FileResponse(
        path,
        media_type="audio/mpeg",
        content_disposition_type="inline",
        headers={"Cache-Control": "private, max-age=3600"},
    )


def cover_track(db: Database, settings: Settings, track_id: str) -> FileResponse:
    row = get_track_row(db, track_id)
    if not row.get("cover_name"):
        raise ApiError(404, "cover_not_found", "У трека нет обложки")
    path = _safe_media_path(settings.covers_path, row["cover_name"])
    return FileResponse(
        path,
        media_type=row.get("cover_mime") or "image/jpeg",
        headers={"Cache-Control": "private, max-age=86400"},
    )
