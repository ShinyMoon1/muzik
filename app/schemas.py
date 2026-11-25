from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


class UserOut(BaseModel):
    id: str
    username: str


class LoginIn(BaseModel):
    username: str = Field(min_length=1, max_length=64)
    password: str = Field(min_length=1, max_length=256)


class TrackOut(BaseModel):
    id: str
    title: str
    artist: str
    album: str
    duration_ms: int
    cover_url: str | None
    stream_url: str
    created_at: datetime


class TrackListOut(BaseModel):
    tracks: list[TrackOut]
    total: int
    limit: int
    offset: int


class FavoriteIdsOut(BaseModel):
    ids: list[str]


class StatsOut(BaseModel):
    tracks: int
    total_bytes: int
    favorites: int


SortMode = Literal["newest", "title", "artist"]
