import { useEffect, useRef, type ReactNode } from "react";

import { reportUnauthorized, api } from "../../api/client";
import { useToast } from "../toast/ToastProvider";
import { useCurrentTrack, usePlayerStore } from "./playerStore";

const MEDIA_ACTIONS = [
  "play",
  "pause",
  "previoustrack",
  "nexttrack",
  "seekto",
] as const;

/**
 * Owns the single <audio> element for the whole app.
 *
 * The Zustand store is the source of truth for queue, playback intent and
 * volume. The element only mirrors that state and reports time back.
 */
export function PlayerProvider({ children }: { children: ReactNode }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const generationRef = useRef(0);
  const track = useCurrentTrack();
  const streamUrl = track?.stream_url ?? null;
  const isPlaying = usePlayerStore((state) => state.isPlaying);
  const volume = usePlayerStore((state) => state.volume);
  const muted = usePlayerStore((state) => state.muted);
  const seekNonce = usePlayerStore((state) => state.seekNonce);
  const { toast } = useToast();

  const playWithGuard = (audio: HTMLAudioElement, generation: number) => {
    void audio.play().catch((cause: unknown) => {
      // A newer track already replaced this one; its own play() call decides
      // the playback state.
      if (generation !== generationRef.current) return;
      // load() intentionally interrupts play(); never treat that as a failure.
      if (cause instanceof DOMException && cause.name === "AbortError") return;
      usePlayerStore.getState().setPlaying(false);
      if (cause instanceof DOMException && cause.name === "NotAllowedError") {
        toast("Браузер заблокировал автозапуск. Нажмите Play, чтобы начать", "info");
      }
    });
  };

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const generation = ++generationRef.current;

    if (!streamUrl) {
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
      return;
    }

    audio.src = streamUrl;
    audio.load();
    if (track && track.duration_ms > 0) {
      usePlayerStore.getState().setDuration(track.duration_ms);
    }
    if (usePlayerStore.getState().isPlaying) {
      playWithGuard(audio, generation);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- playWithGuard is stable enough per render
  }, [streamUrl, track, toast]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !streamUrl) return;
    if (isPlaying) {
      playWithGuard(audio, generationRef.current);
    } else {
      audio.pause();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- guarded play, no deps needed
  }, [isPlaying, streamUrl]);

  // Record playback for recommendations/history. The backend deduplicates
  // repeats inside a 60-second window, so pausing and resuming is harmless.
  useEffect(() => {
    if (!track || !isPlaying) return;
    void api.recordHistory(track.id).catch(() => {
      // History is a nice-to-have; playback must never depend on it.
    });
  }, [track?.id, isPlaying]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = volume;
    audio.muted = muted;
  }, [volume, muted]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const target = usePlayerStore.getState().currentTime / 1000;
    if (!Number.isFinite(target)) return;
    try {
      audio.currentTime = Math.max(0, target);
    } catch {
      return;
    }
    if (usePlayerStore.getState().isPlaying) {
      playWithGuard(audio, generationRef.current);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- seekNonce is the trigger
  }, [seekNonce]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const onTimeUpdate = () => {
      usePlayerStore.getState().setCurrentTime(audio.currentTime * 1000);
    };
    const onDuration = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        usePlayerStore.getState().setDuration(audio.duration * 1000);
      }
    };
    const onEnded = () => {
      usePlayerStore.getState().next(true);
    };
    const onError = () => {
      if (!audio.getAttribute("src")) return;
      const state = usePlayerStore.getState();
      const failed = state.queue[state.currentIndex];
      if (!failed) return;
      // Late error event from a source that was already replaced: ignore it,
      // otherwise it pauses the track the user just selected.
      const expected = new URL(failed.stream_url, window.location.href).href;
      if (audio.currentSrc !== expected) return;

      const wasPlaying = state.isPlaying;
      state.setPlaying(false);

      void (async () => {
        try {
          // The element gives no HTTP status; probe the same URL once.
          const response = await fetch(failed.stream_url, {
            credentials: "same-origin",
            headers: { Range: "bytes=0-1" },
            signal: AbortSignal.timeout(8000),
          });
          if (response.status === 401) {
            reportUnauthorized();
            return;
          }
          if (response.status === 404) {
            const live = usePlayerStore.getState();
            if (live.queue[live.currentIndex]?.id !== failed.id) return;
            live.removeTrackById(failed.id);
            toast(`«${failed.title}» больше нет в библиотеке`, "error");
            if (wasPlaying && usePlayerStore.getState().queue.length > 0) {
              usePlayerStore.getState().setPlaying(true);
            }
            return;
          }
          toast("Не удалось воспроизвести трек. Проверьте файл.", "error");
        } catch {
          toast("Не удалось воспроизвести трек. Проверьте соединение.", "error");
        }
      })();
    };

    audio.addEventListener("timeupdate", onTimeUpdate);
    audio.addEventListener("loadedmetadata", onDuration);
    audio.addEventListener("durationchange", onDuration);
    audio.addEventListener("ended", onEnded);
    audio.addEventListener("error", onError);
    return () => {
      audio.removeEventListener("timeupdate", onTimeUpdate);
      audio.removeEventListener("loadedmetadata", onDuration);
      audio.removeEventListener("durationchange", onDuration);
      audio.removeEventListener("ended", onEnded);
      audio.removeEventListener("error", onError);
    };
  }, [toast]);

  useEffect(() => {
    if (!("mediaSession" in navigator)) return;
    if (!track || typeof MediaMetadata === "undefined") {
      navigator.mediaSession.metadata = null;
      return;
    }
    navigator.mediaSession.metadata = new MediaMetadata({
      title: track.title,
      artist: track.artist || "muzik",
      album: track.album,
      artwork: track.cover_url
        ? [{ src: track.cover_url, sizes: "512x512" }]
        : [],
    });
  }, [track]);

  useEffect(() => {
    if (!("mediaSession" in navigator)) return;
    const session = navigator.mediaSession;
    const state = () => usePlayerStore.getState();
    session.setActionHandler("play", () => state().setPlaying(true));
    session.setActionHandler("pause", () => state().setPlaying(false));
    session.setActionHandler("previoustrack", () => state().prev());
    session.setActionHandler("nexttrack", () => state().next());
    session.setActionHandler("seekto", (details) => {
      if (typeof details.seekTime === "number") {
        state().seek(details.seekTime * 1000);
      }
    });
    return () => {
      for (const action of MEDIA_ACTIONS) {
        session.setActionHandler(action, null);
      }
    };
  }, []);

  useEffect(() => {
    if (!("mediaSession" in navigator)) return;
    navigator.mediaSession.playbackState = isPlaying ? "playing" : "paused";
  }, [isPlaying]);

  return (
    <>
      {children}
      <audio ref={audioRef} preload="metadata" className="audio-engine" />
    </>
  );
}
