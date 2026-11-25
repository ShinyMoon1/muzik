from __future__ import annotations

from fastapi import APIRouter, Depends, Query, Request, Response

from app.deps import require_user
from app.favorites import add_favorite, favorite_ids, list_favorites, remove_favorite
from app.tracks import stats

router = APIRouter(tags=["library"])


@router.get("/favorites")
def favorites_list(
    request: Request,
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    user: dict = Depends(require_user),
):
    return list_favorites(request.app.state.db, user["id"], limit=limit, offset=offset)


@router.get("/favorites/ids")
def favorites_ids(
    request: Request,
    user: dict = Depends(require_user),
):
    return favorite_ids(request.app.state.db, user["id"])


@router.put("/favorites/{track_id}", status_code=204)
def favorite_add(
    track_id: str,
    request: Request,
    user: dict = Depends(require_user),
) -> Response:
    add_favorite(request.app.state.db, user["id"], track_id)
    return Response(status_code=204)


@router.delete("/favorites/{track_id}", status_code=204)
def favorite_remove(
    track_id: str,
    request: Request,
    user: dict = Depends(require_user),
) -> Response:
    remove_favorite(request.app.state.db, user["id"], track_id)
    return Response(status_code=204)


@router.get("/stats")
def library_stats(
    request: Request,
    user: dict = Depends(require_user),
):
    return stats(request.app.state.db, user["id"])
