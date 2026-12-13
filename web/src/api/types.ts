export type UserRole = "admin" | "user";
export type ThemeMode = "dark" | "light";

export type User = {
  id: string;
  username: string;
  email: string | null;
  email_verified: boolean;
  display_name: string;
  role: UserRole;
  theme: ThemeMode;
  pending_email: string | null;
  blocked?: boolean;
};

export type Track = {
  id: string;
  title: string;
  artist: string;
  album: string;
  genre: string;
  release_year: number | null;
  duration_ms: number;
  cover_url: string | null;
  stream_url: string;
  created_at: string;
};

export type TrackList = {
  tracks: Track[];
  total: number;
  limit: number;
  offset: number;
};

export type TrackFilters = {
  q?: string;
  genre?: string;
  year_from?: number;
  year_to?: number;
  min_duration?: number;
  max_duration?: number;
  sort?: string;
  limit?: number;
  offset?: number;
};

export type TrackUpdate = {
  title?: string;
  artist?: string;
  album?: string;
  genre?: string;
  release_year?: number | null;
};

export type Facets = {
  genres: string[];
  min_year: number | null;
  max_year: number | null;
};

export type Stats = {
  tracks: number;
  total_bytes: number;
  favorites: number;
  playlists: number;
  listened: number;
  users: number;
};

export type FavoriteIds = {
  ids: string[];
};

export type Playlist = {
  id: string;
  name: string;
  description: string;
  is_public: boolean;
  owner_id: string;
  owner_name: string;
  track_count: number;
  cover_url: string | null;
  created_at: string;
  updated_at: string;
};

export type PlaylistList = {
  playlists: Playlist[];
};

export type PlaylistDetail = {
  playlist: Playlist;
  tracks: Track[];
};

export type PlaylistInput = {
  name: string;
  description?: string;
  is_public?: boolean;
};

export type HistoryItem = {
  track: Track;
  last_played_at: string;
  play_count: number;
};

export type HistoryList = {
  items: HistoryItem[];
  total: number;
};

export type AdminUser = {
  id: string;
  username: string;
  email: string | null;
  email_verified: boolean;
  display_name: string;
  role: UserRole;
  blocked: boolean;
  created_at: string;
  tracks_uploaded: number;
  playlists: number;
};

export type AdminUserList = {
  users: AdminUser[];
  total: number;
};

export type AdminStats = {
  users: number;
  admins: number;
  blocked: number;
  tracks: number;
  total_bytes: number;
  playlists: number;
  plays_today: number;
};

export type ApiErrorPayload = {
  error?: {
    code?: string;
    message?: string;
    details?: unknown;
  };
};
