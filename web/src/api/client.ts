import type {
  AdminStats,
  AdminUser,
  AdminUserList,
  ApiErrorPayload,
  Facets,
  FavoriteIds,
  HistoryList,
  Playlist,
  PlaylistDetail,
  PlaylistInput,
  PlaylistList,
  Stats,
  ThemeMode,
  Track,
  TrackFilters,
  TrackList,
  TrackUpdate,
  User,
  UserRole,
} from "./types";

const REQUEST_TIMEOUT_MS = 15_000;
const UPLOAD_TIMEOUT_MS = 300_000;
const UNAUTHORIZED_EVENT = "muzik:unauthorized";
const AUTH_PROBE_PATHS = new Set([
  "/api/auth/login",
  "/api/auth/me",
  "/api/auth/register",
  "/api/auth/verify-email",
]);

/**
 * Session identity for in-flight requests.
 *
 * Every request remembers the epoch it started in. A 401 from an older epoch
 * (a request that was sent before a successful login or logout) is ignored, so
 * a late response cannot log the user out of a session that replaced it.
 */
let authEpoch = 0;

export function currentAuthEpoch(): number {
  return authEpoch;
}

export function invalidateAuthEpoch(): void {
  authEpoch += 1;
}

export function onUnauthorized(handler: (epoch: number) => void): () => void {
  const listener = (event: Event) => {
    const detail = (event as CustomEvent<{ epoch?: number }>).detail;
    handler(typeof detail?.epoch === "number" ? detail.epoch : -1);
  };
  window.addEventListener(UNAUTHORIZED_EVENT, listener);
  return () => window.removeEventListener(UNAUTHORIZED_EVENT, listener);
}

function dispatchUnauthorized(epoch: number): void {
  window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT, { detail: { epoch } }));
}

/** Probe the API after a protected resource failed, e.g. an <audio> 401. */
export function reportUnauthorized(): void {
  dispatchUnauthorized(authEpoch);
}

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

function toNetworkError(cause: unknown): never {
  // A caller-driven AbortError keeps its identity so callers can ignore it.
  if (cause instanceof DOMException && cause.name === "AbortError") {
    throw cause;
  }
  if (cause instanceof DOMException && cause.name === "TimeoutError") {
    throw new ApiError(
      0,
      "timeout",
      "Сервер не отвечает. Проверьте соединение и попробуйте ещё раз",
    );
  }
  throw new ApiError(0, "network_error", "Сеть недоступна. Проверьте соединение");
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const epoch = authEpoch;
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  const signal = init.signal ? AbortSignal.any([init.signal, timeout]) : timeout;

  let response: Response;
  try {
    response = await fetch(path, {
      credentials: "same-origin",
      ...init,
      signal,
      headers: {
        Accept: "application/json",
        ...(init.headers ?? {}),
      },
    });
  } catch (cause) {
    toNetworkError(cause);
  }

  if (response.status === 401 && !AUTH_PROBE_PATHS.has(path)) {
    dispatchUnauthorized(epoch);
  }
  if (!response.ok) {
    throw await parseError(response);
  }
  if (response.status === 204) {
    return undefined as T;
  }
  try {
    return (await response.json()) as T;
  } catch {
    throw new ApiError(
      response.status,
      "bad_response",
      "Сервер вернул некорректный ответ",
    );
  }
}

function jsonRequest<T>(path: string, method: string, body?: unknown): Promise<T> {
  return request<T>(path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function withQuery(path: string, params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === "") continue;
    search.set(key, String(value));
  }
  const suffix = search.toString();
  return suffix ? `${path}?${suffix}` : path;
}

export const api = {
  me: () => request<{ user: User }>("/api/auth/me"),
  login: (identifier: string, password: string) =>
    jsonRequest<{ user: User }>("/api/auth/login", "POST", {
      username: identifier,
      password,
    }),
  register: (username: string, email: string, password: string) =>
    jsonRequest<{ user: User; verification_required: boolean }>(
      "/api/auth/register",
      "POST",
      { username, email, password },
    ),
  verifyEmail: (token: string) =>
    jsonRequest<{ user: User }>("/api/auth/verify-email", "POST", { token }),
  resendVerification: (email: string) =>
    jsonRequest<void>("/api/auth/resend-verification", "POST", { email }),
  forgotPassword: (email: string) =>
    jsonRequest<void>("/api/auth/forgot-password", "POST", { email }),
  resetPassword: (token: string, password: string) =>
    jsonRequest<void>("/api/auth/reset-password", "POST", { token, password }),
  logout: () => request<void>("/api/auth/logout", { method: "POST" }),
  logoutAll: () => request<void>("/api/auth/logout-all", { method: "POST" }),
  updateProfile: (changes: { display_name?: string; theme?: ThemeMode }) =>
    jsonRequest<{ user: User }>("/api/auth/profile", "PATCH", changes),
  changePassword: (currentPassword: string, newPassword: string) =>
    jsonRequest<void>("/api/auth/profile/password", "POST", {
      current_password: currentPassword,
      new_password: newPassword,
    }),
  changeEmail: (password: string, email: string) =>
    jsonRequest<{ email: string; verification_required: boolean }>(
      "/api/auth/profile/email",
      "POST",
      { password, email },
    ),

  tracks: (params: TrackFilters = {}) =>
    request<TrackList>(
      withQuery("/api/tracks", {
        q: params.q,
        genre: params.genre,
        year_from: params.year_from,
        year_to: params.year_to,
        min_duration: params.min_duration,
        max_duration: params.max_duration,
        sort: params.sort,
        limit: params.limit,
        offset: params.offset,
      }),
    ),
  facets: () => request<Facets>("/api/tracks/facets"),
  updateTrack: (trackId: string, changes: TrackUpdate) =>
    jsonRequest<Track>(`/api/tracks/${encodeURIComponent(trackId)}`, "PATCH", changes),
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

  playlists: (scope: "mine" | "public") =>
    request<PlaylistList>(`/api/playlists?scope=${scope}`),
  playlist: (playlistId: string) =>
    request<PlaylistDetail>(`/api/playlists/${encodeURIComponent(playlistId)}`),
  createPlaylist: (input: PlaylistInput) =>
    jsonRequest<PlaylistDetail>("/api/playlists", "POST", input),
  updatePlaylist: (playlistId: string, input: Partial<PlaylistInput>) =>
    jsonRequest<PlaylistDetail>(
      `/api/playlists/${encodeURIComponent(playlistId)}`,
      "PATCH",
      input,
    ),
  deletePlaylist: (playlistId: string) =>
    request<void>(`/api/playlists/${encodeURIComponent(playlistId)}`, {
      method: "DELETE",
    }),
  addPlaylistTrack: (playlistId: string, trackId: string) =>
    jsonRequest<void>(
      `/api/playlists/${encodeURIComponent(playlistId)}/tracks`,
      "POST",
      { track_id: trackId },
    ),
  removePlaylistTrack: (playlistId: string, trackId: string) =>
    request<void>(
      `/api/playlists/${encodeURIComponent(playlistId)}/tracks/${encodeURIComponent(trackId)}`,
      { method: "DELETE" },
    ),
  reorderPlaylist: (playlistId: string, trackIds: string[]) =>
    jsonRequest<void>(`/api/playlists/${encodeURIComponent(playlistId)}/order`, "PUT", {
      track_ids: trackIds,
    }),

  history: (limit = 100, offset = 0) =>
    request<HistoryList>(`/api/history?limit=${limit}&offset=${offset}`),
  recordHistory: (trackId: string) =>
    jsonRequest<void>("/api/history", "POST", { track_id: trackId }),
  clearHistory: () => request<void>("/api/history", { method: "DELETE" }),
  recommendations: (limit = 30) =>
    request<TrackList>(`/api/recommendations?limit=${limit}`),

  adminUsers: (q = "", limit = 100, offset = 0) =>
    request<AdminUserList>(
      withQuery("/api/admin/users", { q, limit, offset }),
    ),
  adminUpdateUser: (
    userId: string,
    changes: { role?: UserRole; blocked?: boolean; email_verified?: boolean },
  ) =>
    jsonRequest<AdminUser>(
      `/api/admin/users/${encodeURIComponent(userId)}`,
      "PATCH",
      changes,
    ),
  adminStats: () => request<AdminStats>("/api/admin/stats"),
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isTrack(value: unknown): value is Track {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === "string" &&
    typeof value.title === "string" &&
    typeof value.stream_url === "string"
  );
}

export type UploadOptions = {
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
};

export function uploadTrack(file: File, options: UploadOptions = {}): Promise<Track> {
  const { onProgress, signal } = options;

  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new ApiError(0, "aborted", "Загрузка отменена"));
      return;
    }

    const epoch = authEpoch;
    const xhr = new XMLHttpRequest();
    let settled = false;

    const cleanup = () => {
      signal?.removeEventListener("abort", onAbortSignal);
    };
    const settle = (action: () => void) => {
      if (settled) return;
      settled = true;
      cleanup();
      action();
    };
    const onAbortSignal = () => xhr.abort();

    xhr.open("POST", `/api/tracks?filename=${encodeURIComponent(file.name)}`);
    xhr.withCredentials = true;
    xhr.setRequestHeader("Accept", "application/json");
    // The backend accepts only MP3; normalize the type instead of trusting the
    // operating system's MIME guess for .mp3 files.
    xhr.setRequestHeader("Content-Type", "audio/mpeg");
    xhr.timeout = UPLOAD_TIMEOUT_MS;

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress?.(event.loaded / event.total);
      }
    };
    xhr.onabort = () =>
      settle(() => reject(new ApiError(0, "aborted", "Загрузка отменена")));
    xhr.ontimeout = () =>
      settle(() =>
        reject(
          new ApiError(
            0,
            "timeout",
            "Сервер не принял файл вовремя. Проверьте соединение",
          ),
        ),
      );
    xhr.onerror = () =>
      settle(() => reject(new ApiError(0, "network_error", "Сеть недоступна")));
    xhr.onload = () => {
      if (xhr.status === 401) {
        dispatchUnauthorized(epoch);
      }
      let payload: unknown = null;
      try {
        payload = JSON.parse(xhr.responseText) as unknown;
      } catch {
        // Keep null; a proxy may return HTML.
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        const track = isRecord(payload) ? payload.track : null;
        if (!isTrack(track)) {
          settle(() =>
            reject(
              new ApiError(
                xhr.status,
                "bad_response",
                "Сервер вернул некорректный ответ",
              ),
            ),
          );
          return;
        }
        settle(() => resolve(track));
        return;
      }
      const error = isRecord(payload) && isRecord(payload.error) ? payload.error : null;
      settle(() =>
        reject(
          new ApiError(
            xhr.status,
            typeof error?.code === "string" ? error.code : "upload_failed",
            typeof error?.message === "string"
              ? error.message
              : "Не удалось загрузить файл",
            error?.details,
          ),
        ),
      );
    };

    signal?.addEventListener("abort", onAbortSignal, { once: true });
    xhr.send(file);
  });
}

export type { Playlist, PlaylistDetail };
