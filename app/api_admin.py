from __future__ import annotations

from fastapi import APIRouter, Depends, Query, Request

from app.admin import admin_stats, list_users, update_user
from app.deps import require_admin
from app.schemas import AdminStatsOut, AdminUserListOut, AdminUserOut, AdminUserUpdateIn

router = APIRouter(prefix="/admin", tags=["admin"])


@router.get("/users", response_model=AdminUserListOut)
def users(
    request: Request,
    q: str = Query(default="", max_length=200),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    _admin: dict = Depends(require_admin),
) -> AdminUserListOut:
    return list_users(request.app.state.db, query=q, limit=limit, offset=offset)


@router.patch("/users/{user_id}", response_model=AdminUserOut)
def user_update(
    user_id: str,
    payload: AdminUserUpdateIn,
    request: Request,
    admin: dict = Depends(require_admin),
) -> AdminUserOut:
    return update_user(request.app.state.db, admin["id"], user_id, payload)


@router.get("/stats", response_model=AdminStatsOut)
def stats(request: Request, _admin: dict = Depends(require_admin)) -> AdminStatsOut:
    return admin_stats(request.app.state.db)
