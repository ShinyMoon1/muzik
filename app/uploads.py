from __future__ import annotations

import hashlib
import logging
import os
import re
import shutil
import tempfile
import time
from pathlib import Path, PurePath
from typing import Any
from uuid import uuid4

from fastapi import Request
from mutagen import MutagenError
from mutagen.mp3 import MP3
from psycopg.errors import UniqueViolation
from starlette.concurrency import run_in_threadpool

from app.config import Settings
from app.db import Database
from app.errors import ApiError
from app.tracks import track_out

logger = logging.getLogger(__name__)

ALLOWED_CONTENT_TYPES = {"audio/mpeg", "audio/mp3", "audio/x-mpeg", "application/octet-stream"}
MAX_COVER_BYTES = 5 * 1024 * 1024


def _clean_text(value: Any, max_len: int) -> str:
    text = " ".join(str(value or "").split())
    return text[:max_len]


def sweep_stale_uploads(settings: Settings, max_age_seconds: int = 3600) -> None:
    """Remove temp files left by a crashed or killed upload process."""
    cutoff = time.time() - max_age_seconds
    for path in settings.tmp_path.glob("upload-*"):
        try:
            if path.is_file() and path.stat().st_mtime < cutoff:
                path.unlink(missing_ok=True)
                logger.info("removed stale upload temp file %s", path)
        except OSError:
            logger.warning("could not remove stale temp file %s", path, exc_info=True)


def _id3_text(tags: Any, key: str) -> str:
    if tags is None:
        return ""
    frame = tags.get(key)
    if frame is None:
        return ""
    values = getattr(frame, "text", None)
    if values:
        return " / ".join(str(value) for value in values)
    return str(frame)


def _fallback_metadata(filename: str) -> tuple[str, str]:
    stem = PurePath(filename).stem.strip() or "Без названия"
    for separator in (" - ", " – ", " — "):
        if separator in stem:
            artist, title = stem.split(separator, 1)
            artist, title = artist.strip(), title.strip()
            if artist and title:
                return title, artist
    return stem, ""


def _image_extension(data: bytes) -> tuple[str, str] | None:
    if data.startswith(b"\xff\xd8\xff"):
        return "jpg", "image/jpeg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "png", "image/png"
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "webp", "image/webp"
    return None


def _is_mp3(path: Path) -> bool:
    with path.open("rb") as file:
        head = file.read(10)
    if len(head) >= 3 and head[:3] == b"ID3":
        return True
    # MPEG audio frame sync: 11 bits set.
    return len(head) >= 2 and head[0] == 0xFF and (head[1] & 0xE0) == 0xE0


def _genre_and_year(tags: Any) -> tuple[str, int | None]:
    genre = _clean_text(_id3_text(tags, "TCON"), 60)
    raw_year = _id3_text(tags, "TDRC") or _id3_text(tags, "TYER")
    year_match = re.search(r"\b(19|20)\d{2}\b", raw_year)
    return genre, int(year_match.group(0)) if year_match else None


def read_genre_year(path: Path) -> tuple[str, int | None]:
    """Read only genre/year from an existing file (used by CLI backfill)."""
    audio = MP3(path)
    return _genre_and_year(audio.tags)


def _read_metadata(path: Path, filename: str, track_id: str, settings: Settings) -> dict[str, Any]:
    title, artist = _fallback_metadata(filename)
    album = ""
    genre = ""
    release_year: int | None = None
    duration_ms = 0
    cover_name: str | None = None
    cover_mime: str | None = None

    try:
        audio = MP3(path)
    except (MutagenError, OSError) as exc:
        raise ApiError(415, "invalid_audio", "Файл не похож на корректный MP3") from exc

    tags = audio.tags
    title = _clean_text(_id3_text(tags, "TIT2") or title, 300) or "Без названия"
    artist = _clean_text(_id3_text(tags, "TPE1") or artist, 200)
    album = _clean_text(_id3_text(tags, "TALB") or album, 200)
    genre, release_year = _genre_and_year(tags)

    try:
        if audio.info and audio.info.length:
            duration_ms = max(0, int(audio.info.length * 1000))
    except (AttributeError, ValueError):
        duration_ms = 0

    if tags is not None:
        pictures = tags.getall("APIC")
        for picture in pictures:
            data = getattr(picture, "data", b"") or b""
            if not data or len(data) > MAX_COVER_BYTES:
                continue
            image = _image_extension(data)
            if image is None:
                continue
            ext, normalized_mime = image
            cover_name = f"{track_id}.{ext}"
            cover_mime = normalized_mime
            (settings.covers_path / cover_name).write_bytes(data)
            break

    return {
        "title": title,
        "artist": artist,
        "album": album,
        "genre": genre,
        "release_year": release_year,
        "duration_ms": duration_ms,
        "cover_name": cover_name,
        "cover_mime": cover_mime,
    }


def _store_track(
    tmp_path: Path,
    filename: str,
    sha256: str,
    settings: Settings,
    db: Database,
    uploader_id: str,
) -> dict[str, Any]:
    if not _is_mp3(tmp_path):
        raise ApiError(415, "invalid_audio", "Поддерживаются только MP3-файлы")

    with db.connection() as conn:
        existing = conn.execute(
            """
            select id::text as id, title, artist, album, genre, release_year,
                   duration_ms, cover_name, cover_mime, file_name, file_size, sha256,
                   uploaded_by::text as uploaded_by, created_at
            from tracks where sha256 = %s
            """,
            (sha256,),
        ).fetchone()
    if existing is not None:
        raise ApiError(
            409,
            "duplicate_track",
            "Этот файл уже есть в библиотеке",
            details={"track": track_out(existing).model_dump(mode="json")},
        )

    track_id = str(uuid4())
    file_name = f"{track_id}.mp3"
    final_path = settings.tracks_path / file_name
    try:
        metadata = _read_metadata(tmp_path, filename, track_id, settings)
        file_size = tmp_path.stat().st_size
        os.replace(tmp_path, final_path)
        with db.connection() as conn:
            try:
                row = conn.execute(
                    """
                    insert into tracks (
                        id, title, artist, album, genre, release_year, duration_ms,
                        file_name, file_size, mime, sha256, cover_name, cover_mime,
                        search_text, uploaded_by
                    )
                    values (
                        %s::uuid, %s, %s, %s, %s, %s, %s, %s, %s, 'audio/mpeg',
                        %s, %s, %s, %s, %s::uuid
                    )
                    returning id::text as id, title, artist, album, genre, release_year,
                              duration_ms, cover_name, cover_mime, file_name, file_size,
                              sha256, uploaded_by::text as uploaded_by, created_at
                    """,
                    (
                        track_id,
                        metadata["title"],
                        metadata["artist"],
                        metadata["album"],
                        metadata["genre"],
                        metadata["release_year"],
                        metadata["duration_ms"],
                        file_name,
                        file_size,
                        sha256,
                        metadata["cover_name"],
                        metadata["cover_mime"],
                        " ".join(
                            [
                                metadata["title"],
                                metadata["artist"],
                                metadata["album"],
                                metadata["genre"],
                            ]
                        ).casefold(),
                        uploader_id,
                    ),
                ).fetchone()
                conn.commit()
            except UniqueViolation as exc:
                conn.rollback()
                duplicate = conn.execute(
                    """
                    select id::text as id, title, artist, album, genre, release_year,
                           duration_ms, cover_name, cover_mime, file_name, file_size,
                           sha256, uploaded_by::text as uploaded_by, created_at
                    from tracks where sha256 = %s
                    """,
                    (sha256,),
                ).fetchone()
                details = (
                    {"track": track_out(duplicate).model_dump(mode="json")}
                    if duplicate is not None
                    else None
                )
                raise ApiError(
                    409,
                    "duplicate_track",
                    "Этот файл уже есть в библиотеке",
                    details=details,
                ) from exc
        if row is None:
            raise ApiError(500, "internal_error", "Не удалось сохранить трек")
        return row
    except Exception:
        # A COMMIT can raise after the server actually committed. Never delete
        # the audio/cover if the row is present, or a surviving DB row would
        # point at a missing file.
        row_exists = True
        try:
            with db.connection() as conn:
                row_exists = (
                    conn.execute("select 1 from tracks where id = %s::uuid", (track_id,)).fetchone()
                    is not None
                )
        except Exception:
            logger.warning("could not verify track %s before cleanup", track_id, exc_info=True)
        if not row_exists:
            final_path.unlink(missing_ok=True)
            for cover in settings.covers_path.glob(f"{track_id}.*"):
                cover.unlink(missing_ok=True)
        raise


async def receive_upload(
    request: Request, filename: str, settings: Settings, db: Database, uploader_id: str
) -> dict[str, Any]:
    content_type = request.headers.get("content-type", "").split(";")[0].strip().lower()
    if content_type not in ALLOWED_CONTENT_TYPES:
        raise ApiError(415, "unsupported_media_type", "Ожидается MP3 (audio/mpeg)")

    limit = settings.upload_limit_bytes
    raw_length = request.headers.get("content-length")
    if raw_length:
        try:
            if int(raw_length) > limit:
                raise ApiError(
                    413, "file_too_large", f"Максимальный размер: {settings.max_upload_mb} МБ"
                )
        except ValueError:
            raise ApiError(400, "bad_content_length", "Некорректный Content-Length") from None

    free_bytes = shutil.disk_usage(settings.tmp_path).free
    if free_bytes < limit + 100 * 1024 * 1024:
        raise ApiError(507, "insufficient_storage", "На сервере недостаточно места")

    safe_name = _clean_text(PurePath(filename).name, 255) or "track.mp3"
    fd, tmp_name = tempfile.mkstemp(prefix="upload-", suffix=".mp3", dir=settings.tmp_path)
    os.close(fd)
    tmp_path = Path(tmp_name)
    digest = hashlib.sha256()
    size = 0
    try:
        with tmp_path.open("wb") as output:
            async for chunk in request.stream():
                if not chunk:
                    continue
                size += len(chunk)
                if size > limit:
                    raise ApiError(
                        413, "file_too_large", f"Максимальный размер: {settings.max_upload_mb} МБ"
                    )
                digest.update(chunk)
                output.write(chunk)
        if size == 0:
            raise ApiError(400, "empty_file", "Файл пустой")
        return await run_in_threadpool(
            _store_track, tmp_path, safe_name, digest.hexdigest(), settings, db, uploader_id
        )
    finally:
        tmp_path.unlink(missing_ok=True)
