from __future__ import annotations

from fastapi import APIRouter, Depends, Query, Request, Response

from app.deps import require_user
from app.history import clear_history, list_history, recommendations, record_play
from app.schemas import HistoryIn, HistoryListOut, TrackListOut

router = APIRouter(tags=["history"])


@router.post("/history", status_code=204)
def history_add(
    payload: HistoryIn,
    request: Request,
    user: dict = Depends(require_user),
) -> Response:
    record_play(request.app.state.db, user["id"], payload.track_id)
    return Response(status_code=204)


@router.get("/history", response_model=HistoryListOut)
def history_list(
    request: Request,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    user: dict = Depends(require_user),
) -> HistoryListOut:
    return list_history(request.app.state.db, user["id"], limit, offset)


@router.delete("/history", status_code=204)
def history_clear(
    request: Request,
    user: dict = Depends(require_user),
) -> Response:
    clear_history(request.app.state.db, user["id"])
    return Response(status_code=204)


@router.get("/recommendations", response_model=TrackListOut)
def recommendation_list(
    request: Request,
    limit: int = Query(default=30, ge=1, le=100),
    user: dict = Depends(require_user),
) -> TrackListOut:
    return recommendations(request.app.state.db, user["id"], limit)
