export type User = {
  id: string;
  username: string;
};

export type Track = {
  id: string;
  title: string;
  artist: string;
  album: string;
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

export type Stats = {
  tracks: number;
  total_bytes: number;
  favorites: number;
};

export type FavoriteIds = {
  ids: string[];
};

export type ApiErrorPayload = {
  error?: {
    code?: string;
    message?: string;
    details?: unknown;
  };
};
