from __future__ import annotations

from fastapi import APIRouter, Depends, Query, Request, Response

from app.deps import require_user
from app.playlists import (
    add_track,
    create_playlist,
    delete_playlist,
    get_playlist,
    list_playlists,
    remove_track,
    reorder_tracks,
    update_playlist,
)
from app.schemas import (
    PlaylistCreateIn,
    PlaylistDetailOut,
    PlaylistListOut,
    PlaylistReorderIn,
    PlaylistScope,
    PlaylistTrackIn,
    PlaylistUpdateIn,
)

router = APIRouter(prefix="/playlists", tags=["playlists"])


@router.get("", response_model=PlaylistListOut)
def playlists(
    request: Request,
    scope: PlaylistScope = Query(default="mine"),
    user: dict = Depends(require_user),
) -> PlaylistListOut:
    return list_playlists(request.app.state.db, user["id"], scope)


@router.post("", status_code=201, response_model=PlaylistDetailOut)
def playlist_create(
    payload: PlaylistCreateIn,
    request: Request,
    user: dict = Depends(require_user),
) -> PlaylistDetailOut:
    return create_playlist(request.app.state.db, user["id"], payload)


@router.get("/{playlist_id}", response_model=PlaylistDetailOut)
def playlist_detail(
    playlist_id: str,
    request: Request,
    user: dict = Depends(require_user),
) -> PlaylistDetailOut:
    return get_playlist(
        request.app.state.db,
        user["id"],
        playlist_id,
        admin=user.get("role") == "admin",
    )


@router.patch("/{playlist_id}", response_model=PlaylistDetailOut)
def playlist_update(
    playlist_id: str,
    payload: PlaylistUpdateIn,
    request: Request,
    user: dict = Depends(require_user),
) -> PlaylistDetailOut:
    return update_playlist(
        request.app.state.db,
        user["id"],
        playlist_id,
        payload,
        admin=user.get("role") == "admin",
    )


@router.delete("/{playlist_id}", status_code=204)
def playlist_delete(
    playlist_id: str,
    request: Request,
    user: dict = Depends(require_user),
) -> Response:
    delete_playlist(
        request.app.state.db,
        user["id"],
        playlist_id,
        admin=user.get("role") == "admin",
    )
    return Response(status_code=204)


@router.post("/{playlist_id}/tracks", status_code=204)
def playlist_add_track(
    playlist_id: str,
    payload: PlaylistTrackIn,
    request: Request,
    user: dict = Depends(require_user),
) -> Response:
    add_track(
        request.app.state.db,
        user["id"],
        playlist_id,
        payload.track_id,
        admin=user.get("role") == "admin",
    )
    return Response(status_code=204)


@router.delete("/{playlist_id}/tracks/{track_id}", status_code=204)
def playlist_remove_track(
    playlist_id: str,
    track_id: str,
    request: Request,
    user: dict = Depends(require_user),
) -> Response:
    remove_track(
        request.app.state.db,
        user["id"],
        playlist_id,
        track_id,
        admin=user.get("role") == "admin",
    )
    return Response(status_code=204)


@router.put("/{playlist_id}/order", status_code=204)
def playlist_reorder(
    playlist_id: str,
    payload: PlaylistReorderIn,
    request: Request,
    user: dict = Depends(require_user),
) -> Response:
    reorder_tracks(
        request.app.state.db,
        user["id"],
        playlist_id,
        payload.track_ids,
        admin=user.get("role") == "admin",
    )
    return Response(status_code=204)
