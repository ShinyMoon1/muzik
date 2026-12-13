import { create } from "zustand";
import { persist, type PersistStorage } from "zustand/middleware";

import type { Track } from "../../api/types";
import { clamp, nextIndex, prevIndex, type RepeatMode } from "./playerLogic";

type PlayerState = {
  queue: Track[];
  currentIndex: number;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  muted: boolean;
  repeat: RepeatMode;
  shuffle: boolean;
  queueOpen: boolean;
  seekNonce: number;

  playTrack: (track: Track, queue?: Track[]) => void;
  playQueue: (tracks: Track[], startIndex?: number) => void;
  playAtIndex: (index: number) => void;
  togglePlay: () => void;
  setPlaying: (playing: boolean) => void;
  next: (auto?: boolean) => void;
  prev: () => void;
  seek: (timeMs: number) => void;
  setCurrentTime: (timeMs: number) => void;
  setDuration: (durationMs: number) => void;
  setVolume: (volume: number) => void;
  toggleMute: () => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  addToQueue: (track: Track) => void;
  removeFromQueue: (index: number) => void;
  removeTrackById: (trackId: string) => void;
  clearQueue: () => void;
  toggleQueue: () => void;
  reset: () => void;
};

const initialState = {
  queue: [] as Track[],
  currentIndex: -1,
  isPlaying: false,
  currentTime: 0,
  duration: 0,
  volume: 0.8,
  muted: false,
  repeat: "off" as RepeatMode,
  shuffle: false,
  queueOpen: false,
  seekNonce: 0,
};

const PERSIST_KEY = "muzik-player";
const PERSIST_VERSION = 1;
const PERSIST_WRITE_DELAY_MS = 700;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function sanitizeTrack(value: unknown): Track | null {
  if (!isRecord(value)) return null;
  if (
    typeof value.id !== "string" ||
    typeof value.title !== "string" ||
    typeof value.stream_url !== "string"
  ) {
    return null;
  }
  return {
    id: value.id,
    title: value.title,
    artist: typeof value.artist === "string" ? value.artist : "",
    album: typeof value.album === "string" ? value.album : "",
    genre: typeof value.genre === "string" ? value.genre : "",
    release_year:
      typeof value.release_year === "number" && Number.isFinite(value.release_year)
        ? value.release_year
        : null,
    duration_ms:
      typeof value.duration_ms === "number" && Number.isFinite(value.duration_ms)
        ? value.duration_ms
        : 0,
    cover_url: typeof value.cover_url === "string" ? value.cover_url : null,
    stream_url: value.stream_url,
    created_at: typeof value.created_at === "string" ? value.created_at : "",
  };
}

/**
 * Cheap identity for the persisted slice.
 *
 * `timeupdate` writes currentTime ~4 times per second; comparing this signature
 * before serializing avoids a full JSON pass over the queue on every tick.
 */
function persistedSignature(state: unknown): string {
  if (!isRecord(state)) return "";
  const queue = Array.isArray(state.queue) ? state.queue : [];
  const ids = queue.map((item) =>
    isRecord(item) && typeof item.id === "string" ? item.id : "?",
  );
  return JSON.stringify([
    ids,
    state.currentIndex,
    state.volume,
    state.muted,
    state.repeat,
    state.shuffle,
  ]);
}

let pendingWrite: { name: string; value: unknown } | null = null;
let writeTimer: number | null = null;
let scheduledSignature = "";
let writtenSignature = "";

function flushPersistedState(): void {
  if (typeof window === "undefined") return;
  if (writeTimer !== null) {
    window.clearTimeout(writeTimer);
    writeTimer = null;
  }
  if (!pendingWrite) return;
  const { name, value } = pendingWrite;
  pendingWrite = null;
  const signature = persistedSignature(
    isRecord(value) ? value.state : undefined,
  );
  if (signature === writtenSignature) return;
  writtenSignature = signature;
  try {
    window.localStorage.setItem(name, JSON.stringify(value));
  } catch {
    // Quota or private mode: playback still works without persistence.
  }
}

if (typeof window !== "undefined") {
  window.addEventListener("pagehide", flushPersistedState);
}

const playerStorage: PersistStorage<unknown, unknown> = {
  getItem: (name) => {
    if (pendingWrite?.name === name) {
      const value = pendingWrite.value;
      if (isRecord(value) && "state" in value) {
        return {
          state: value.state,
          version: typeof value.version === "number" ? value.version : PERSIST_VERSION,
        };
      }
    }
    try {
      const raw = window.localStorage.getItem(name);
      if (!raw) return null;
      const parsed: unknown = JSON.parse(raw);
      if (!isRecord(parsed) || !("state" in parsed)) return null;
      return {
        state: parsed.state,
        version: typeof parsed.version === "number" ? parsed.version : 0,
      };
    } catch {
      return null;
    }
  },
  setItem: (name, value) => {
    const signature = persistedSignature(value.state);
    if (signature === scheduledSignature) return;
    scheduledSignature = signature;
    pendingWrite = { name, value };
    if (typeof window === "undefined") {
      flushPersistedState();
      return;
    }
    if (writeTimer === null) {
      writeTimer = window.setTimeout(flushPersistedState, PERSIST_WRITE_DELAY_MS);
    }
  },
  removeItem: (name) => {
    pendingWrite = null;
    scheduledSignature = "";
    writtenSignature = "";
    try {
      window.localStorage.removeItem(name);
    } catch {
      // Ignore unavailable storage.
    }
  },
};

export const usePlayerStore = create<PlayerState>()(
  persist<PlayerState, [], [], unknown>(
    (set, get) => ({
      ...initialState,

      playTrack: (track, queue) => {
        const currentQueue = queue ? [...queue] : [...get().queue];
        let index = currentQueue.findIndex((item) => item.id === track.id);
        if (index === -1) {
          currentQueue.push(track);
          index = currentQueue.length - 1;
        }
        set({
          queue: currentQueue,
          currentIndex: index,
          isPlaying: true,
          currentTime: 0,
          duration: 0,
          seekNonce: get().seekNonce + 1,
        });
      },

      playQueue: (tracks, startIndex = 0) => {
        if (tracks.length === 0) return;
        const index = clamp(startIndex, 0, tracks.length - 1);
        set({
          queue: [...tracks],
          currentIndex: index,
          isPlaying: true,
          currentTime: 0,
          duration: 0,
          seekNonce: get().seekNonce + 1,
        });
      },

      playAtIndex: (index) => {
        const { queue } = get();
        if (queue.length === 0) return;
        set({
          currentIndex: clamp(index, 0, queue.length - 1),
          isPlaying: true,
          currentTime: 0,
          duration: 0,
          seekNonce: get().seekNonce + 1,
        });
      },

      togglePlay: () => {
        const { queue, currentIndex, isPlaying } = get();
        if (queue.length === 0) return;
        if (currentIndex < 0 || currentIndex >= queue.length) {
          set({ currentIndex: 0, isPlaying: true });
          return;
        }
        set({ isPlaying: !isPlaying });
      },

      setPlaying: (playing) => set({ isPlaying: playing }),

      next: (auto = false) => {
        const { queue, currentIndex, repeat, shuffle, seekNonce } = get();
        const index = nextIndex(currentIndex, queue.length, repeat, shuffle, auto);
        if (index === null) {
          set({ isPlaying: false });
          return;
        }
        if (index === currentIndex) {
          set({ currentTime: 0, seekNonce: seekNonce + 1, isPlaying: true });
          return;
        }
        set({ currentIndex: index, currentTime: 0, duration: 0, isPlaying: true });
      },

      prev: () => {
        const { queue, currentIndex, repeat, shuffle, currentTime } = get();
        if (currentTime > 3000) {
          get().seek(0);
          return;
        }
        const index = prevIndex(currentIndex, queue.length, repeat, shuffle);
        if (index === null) {
          get().seek(0);
          return;
        }
        set({ currentIndex: index, currentTime: 0, duration: 0, isPlaying: true });
      },

      seek: (timeMs) => {
        const { duration, seekNonce } = get();
        set({
          currentTime: clamp(timeMs, 0, duration || Number.MAX_SAFE_INTEGER),
          seekNonce: seekNonce + 1,
        });
      },

      setCurrentTime: (timeMs) => set({ currentTime: Math.max(0, timeMs) }),
      setDuration: (durationMs) => set({ duration: Math.max(0, durationMs) }),

      setVolume: (volume) => set({ volume: clamp(volume, 0, 1), muted: false }),
      toggleMute: () => set({ muted: !get().muted }),
      toggleShuffle: () => set({ shuffle: !get().shuffle }),
      cycleRepeat: () =>
        set({
          repeat: get().repeat === "off" ? "all" : get().repeat === "all" ? "one" : "off",
        }),

      addToQueue: (track) => {
        const { queue, currentIndex } = get();
        if (queue.length === 0) {
          set({ queue: [track], currentIndex: 0 });
          return;
        }
        set({ queue: [...queue, track], currentIndex: Math.max(currentIndex, 0) });
      },

      removeFromQueue: (index) => {
        const { queue, currentIndex, isPlaying } = get();
        if (index < 0 || index >= queue.length) return;
        const nextQueue = queue.filter((_, itemIndex) => itemIndex !== index);
        if (nextQueue.length === 0) {
          set({ ...initialState, volume: get().volume, muted: get().muted });
          return;
        }
        let nextCurrent = currentIndex;
        if (index < currentIndex) nextCurrent = currentIndex - 1;
        if (index === currentIndex) nextCurrent = Math.min(currentIndex, nextQueue.length - 1);
        set({
          queue: nextQueue,
          currentIndex: nextCurrent,
          isPlaying,
          ...(index === currentIndex ? { currentTime: 0, duration: 0 } : {}),
        });
      },

      removeTrackById: (trackId) => {
        let index = get().queue.findIndex((item) => item.id === trackId);
        while (index >= 0) {
          get().removeFromQueue(index);
          index = get().queue.findIndex((item) => item.id === trackId);
        }
      },

      clearQueue: () =>
        set({
          queue: [],
          currentIndex: -1,
          isPlaying: false,
          currentTime: 0,
          duration: 0,
          queueOpen: false,
        }),

      toggleQueue: () => set({ queueOpen: !get().queueOpen }),

      reset: () =>
        set({
          ...initialState,
          volume: get().volume,
          muted: get().muted,
          queueOpen: false,
        }),
    }),
    {
      name: PERSIST_KEY,
      version: PERSIST_VERSION,
      storage: playerStorage,
      partialize: (state) => ({
        queue: state.queue,
        currentIndex: state.currentIndex,
        volume: state.volume,
        muted: state.muted,
        repeat: state.repeat,
        shuffle: state.shuffle,
      }),
      migrate: (persisted) => persisted,
      merge: (persisted, current) => {
        const saved = isRecord(persisted) ? persisted : {};
        const queue = Array.isArray(saved.queue)
          ? saved.queue
              .map(sanitizeTrack)
              .filter((item): item is Track => item !== null)
          : [];
        const index =
          typeof saved.currentIndex === "number" && Number.isFinite(saved.currentIndex)
            ? Math.trunc(saved.currentIndex)
            : -1;
        const volume =
          typeof saved.volume === "number" && Number.isFinite(saved.volume)
            ? clamp(saved.volume, 0, 1)
            : current.volume;
        const repeat: RepeatMode =
          saved.repeat === "all" || saved.repeat === "one" ? saved.repeat : "off";
        return {
          ...current,
          queue,
          currentIndex:
            queue.length === 0 ? -1 : Math.min(Math.max(index, 0), queue.length - 1),
          volume,
          muted: saved.muted === true,
          repeat,
          shuffle: saved.shuffle === true,
          isPlaying: false,
          currentTime: 0,
          duration: 0,
          queueOpen: false,
          seekNonce: 0,
        };
      },
    },
  ),
);

export function useCurrentTrack(): Track | null {
  return usePlayerStore((state) => state.queue[state.currentIndex] ?? null);
}
