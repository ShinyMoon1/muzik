import type {
  ApiErrorPayload,
  FavoriteIds,
  Stats,
  Track,
  TrackList,
  User,
} from "./types";

export class ApiError extends Error {
  status: number;
  code: string;
  details: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function parseError(response: Response): Promise<ApiError> {
  let payload: ApiErrorPayload | null = null;
  try {
    payload = (await response.json()) as ApiErrorPayload;
  } catch {
    // Non-JSON error (proxy, HTML page, etc.).
  }
  const error = payload?.error;
  return new ApiError(
    response.status,
    error?.code ?? "http_error",
    error?.message ?? `Ошибка запроса (${response.status})`,
    error?.details,
  );
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(path, {
    credentials: "same-origin",
    ...init,
    headers: {
      Accept: "application/json",
      ...(init.headers ?? {}),
    },
  });

  if (response.status === 401) {
    window.dispatchEvent(new Event("muzik:unauthorized"));
  }
  if (!response.ok) {
    throw await parseError(response);
  }
  if (response.status === 204) {
    return undefined as T;
  }
  return (await response.json()) as T;
}

function jsonRequest<T>(path: string, method: string, body?: unknown): Promise<T> {
  return request<T>(path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

export const api = {
  me: () => request<{ user: User }>("/api/auth/me"),
  login: (username: string, password: string) =>
    jsonRequest<{ user: User }>("/api/auth/login", "POST", { username, password }),
  logout: () => request<void>("/api/auth/logout", { method: "POST" }),

  tracks: (params: { q?: string; sort?: string; limit?: number; offset?: number } = {}) => {
    const search = new URLSearchParams();
    if (params.q) search.set("q", params.q);
    if (params.sort) search.set("sort", params.sort);
    if (params.limit !== undefined) search.set("limit", String(params.limit));
    if (params.offset !== undefined) search.set("offset", String(params.offset));
    const suffix = search.toString();
    return request<TrackList>(`/api/tracks${suffix ? `?${suffix}` : ""}`);
  },

  stats: () => request<Stats>("/api/stats"),
  deleteTrack: (trackId: string) =>
    request<void>(`/api/tracks/${encodeURIComponent(trackId)}`, { method: "DELETE" }),

  favorites: (limit = 500, offset = 0) =>
    request<TrackList>(`/api/favorites?limit=${limit}&offset=${offset}`),
  favoriteIds: () => request<FavoriteIds>("/api/favorites/ids"),
  addFavorite: (trackId: string) =>
    request<void>(`/api/favorites/${encodeURIComponent(trackId)}`, { method: "PUT" }),
  removeFavorite: (trackId: string) =>
    request<void>(`/api/favorites/${encodeURIComponent(trackId)}`, { method: "DELETE" }),
};

export function uploadTrack(
  file: File,
  onProgress: (fraction: number) => void,
): Promise<Track> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `/api/tracks?filename=${encodeURIComponent(file.name)}`);
    xhr.withCredentials = true;
    xhr.setRequestHeader("Accept", "application/json");
    // The backend accepts only MP3; normalize the type instead of trusting the
    // operating system's MIME guess for .mp3 files.
    xhr.setRequestHeader("Content-Type", "audio/mpeg");

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress(event.loaded / event.total);
      }
    };
    xhr.onerror = () => reject(new ApiError(0, "network_error", "Сеть недоступна"));
    xhr.onload = () => {
      if (xhr.status === 401) {
        window.dispatchEvent(new Event("muzik:unauthorized"));
      }
      let payload: unknown = null;
      try {
        payload = JSON.parse(xhr.responseText) as unknown;
      } catch {
        // Keep null; a proxy may return HTML.
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve((payload as { track: Track }).track);
        return;
      }
      const errorPayload = payload as ApiErrorPayload | null;
      const error = errorPayload?.error;
      reject(
        new ApiError(
          xhr.status,
          error?.code ?? "upload_failed",
          error?.message ?? "Не удалось загрузить файл",
          error?.details,
        ),
      );
    };
    xhr.send(file);
  });
}
