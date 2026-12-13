from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


class UserOut(BaseModel):
    id: str
    username: str
    email: str | None = None
    email_verified: bool = False
    display_name: str = ""
    role: Literal["admin", "user"] = "user"
    theme: Literal["dark", "light"] = "dark"
    pending_email: str | None = None


class LoginIn(BaseModel):
    # Kept as `username` for compatibility; email is accepted too.
    username: str = Field(min_length=1, max_length=254)
    password: str = Field(min_length=1, max_length=256)


class RegisterIn(BaseModel):
    username: str = Field(min_length=1, max_length=64)
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=1, max_length=256)


class TokenIn(BaseModel):
    token: str = Field(min_length=10, max_length=256)


class EmailIn(BaseModel):
    email: str = Field(min_length=3, max_length=254)


class ResetPasswordIn(TokenIn):
    password: str = Field(min_length=1, max_length=256)


class ChangePasswordIn(BaseModel):
    current_password: str = Field(min_length=1, max_length=256)
    new_password: str = Field(min_length=1, max_length=256)


class ChangeEmailIn(BaseModel):
    password: str = Field(min_length=1, max_length=256)
    email: str = Field(min_length=3, max_length=254)


class ProfileUpdateIn(BaseModel):
    display_name: str | None = Field(default=None, max_length=80)
    theme: Literal["dark", "light"] | None = None


class TrackOut(BaseModel):
    id: str
    title: str
    artist: str
    album: str
    genre: str = ""
    release_year: int | None = None
    duration_ms: int
    cover_url: str | None
    stream_url: str
    created_at: datetime


class TrackListOut(BaseModel):
    tracks: list[TrackOut]
    total: int
    limit: int
    offset: int


class TrackUpdateIn(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=300)
    artist: str | None = Field(default=None, max_length=200)
    album: str | None = Field(default=None, max_length=200)
    genre: str | None = Field(default=None, max_length=60)
    release_year: int | None = Field(default=None, ge=1900, le=2100)


class FacetsOut(BaseModel):
    genres: list[str]
    min_year: int | None
    max_year: int | None


class FavoriteIdsOut(BaseModel):
    ids: list[str]


class StatsOut(BaseModel):
    tracks: int
    total_bytes: int
    favorites: int
    playlists: int = 0
    listened: int = 0
    users: int = 1


class PlaylistOut(BaseModel):
    id: str
    name: str
    description: str
    is_public: bool
    owner_id: str
    owner_name: str
    track_count: int
    cover_url: str | None
    created_at: datetime
    updated_at: datetime


class PlaylistListOut(BaseModel):
    playlists: list[PlaylistOut]


class PlaylistDetailOut(BaseModel):
    playlist: PlaylistOut
    tracks: list[TrackOut]


class PlaylistCreateIn(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    description: str = Field(default="", max_length=500)
    is_public: bool = False


class PlaylistUpdateIn(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=100)
    description: str | None = Field(default=None, max_length=500)
    is_public: bool | None = None


class PlaylistTrackIn(BaseModel):
    track_id: str


class PlaylistReorderIn(BaseModel):
    track_ids: list[str] = Field(min_length=1, max_length=10000)


class HistoryItemOut(BaseModel):
    track: TrackOut
    last_played_at: datetime
    play_count: int


class HistoryListOut(BaseModel):
    items: list[HistoryItemOut]
    total: int


class HistoryIn(BaseModel):
    track_id: str


class AdminUserOut(BaseModel):
    id: str
    username: str
    email: str | None
    email_verified: bool
    display_name: str
    role: Literal["admin", "user"]
    blocked: bool
    created_at: datetime
    tracks_uploaded: int = 0
    playlists: int = 0


class AdminUserListOut(BaseModel):
    users: list[AdminUserOut]
    total: int


class AdminUserUpdateIn(BaseModel):
    role: Literal["admin", "user"] | None = None
    blocked: bool | None = None
    email_verified: bool | None = None


class AdminStatsOut(BaseModel):
    users: int
    admins: int
    blocked: int
    tracks: int
    total_bytes: int
    playlists: int
    plays_today: int


SortMode = Literal["newest", "title", "artist", "duration", "year"]
PlaylistScope = Literal["mine", "public"]
