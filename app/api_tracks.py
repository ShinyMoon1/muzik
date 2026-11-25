from __future__ import annotations

from fastapi import APIRouter, Depends, Query, Request, Response
from fastapi.responses import FileResponse

from app.config import Settings
from app.db import Database
from app.deps import require_user
from app.media import cover_track, stream_track
from app.schemas import SortMode, TrackOut
from app.tracks import delete_track, get_track_row, list_tracks, track_out
from app.uploads import receive_upload

router = APIRouter(prefix="/tracks", tags=["tracks"])


@router.get("")
def tracks(
    request: Request,
    q: str = Query(default="", max_length=200),
    sort: SortMode = Query(default="newest"),
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    _user: dict = Depends(require_user),
):
    db: Database = request.app.state.db
    return list_tracks(db, query=q, sort=sort, limit=limit, offset=offset)


@router.post("", status_code=201)
async def upload(
    request: Request,
    filename: str = Query(default="track.mp3", max_length=255),
    _user: dict = Depends(require_user),
) -> dict:
    db: Database = request.app.state.db
    settings: Settings = request.app.state.settings
    row = await receive_upload(request, filename, settings, db)
    return {"track": track_out(row)}


@router.delete("/{track_id}", status_code=204)
def remove(
    track_id: str,
    request: Request,
    _user: dict = Depends(require_user),
) -> Response:
    delete_track(request.app.state.db, request.app.state.settings, track_id)
    return Response(status_code=204)


@router.get("/{track_id}/stream")
def stream(
    track_id: str,
    request: Request,
    _user: dict = Depends(require_user),
) -> FileResponse:
    return stream_track(request.app.state.db, request.app.state.settings, track_id)


@router.get("/{track_id}/cover")
def cover(
    track_id: str,
    request: Request,
    _user: dict = Depends(require_user),
) -> FileResponse:
    return cover_track(request.app.state.db, request.app.state.settings, track_id)


@router.get("/{track_id}", response_model=TrackOut)
def track_detail(
    track_id: str,
    request: Request,
    _user: dict = Depends(require_user),
) -> TrackOut:
    return track_out(get_track_row(request.app.state.db, track_id))
