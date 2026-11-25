import { useEffect, useRef, type ReactNode } from "react";

import { useToast } from "../toast/ToastProvider";
import { useCurrentTrack, usePlayerStore } from "./playerStore";

/**
 * Owns the single <audio> element for the whole app.
 *
 * The Zustand store is the source of truth for queue, playback intent and
 * volume. The element only mirrors that state and reports time back.
 */
export function PlayerProvider({ children }: { children: ReactNode }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const track = useCurrentTrack();
  const trackId = track?.id ?? null;
  const streamUrl = track?.stream_url ?? null;
  const isPlaying = usePlayerStore((state) => state.isPlaying);
  const volume = usePlayerStore((state) => state.volume);
  const muted = usePlayerStore((state) => state.muted);
  const seekNonce = usePlayerStore((state) => state.seekNonce);
  const { toast } = useToast();

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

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
      void audio.play().catch(() => usePlayerStore.getState().setPlaying(false));
    }
  }, [streamUrl, track]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !streamUrl) return;
    if (isPlaying) {
      void audio.play().catch(() => usePlayerStore.getState().setPlaying(false));
    } else {
      audio.pause();
    }
  }, [isPlaying, streamUrl]);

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
      void audio.play().catch(() => usePlayerStore.getState().setPlaying(false));
    }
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
      usePlayerStore.getState().setPlaying(false);
      toast("Не удалось воспроизвести трек. Проверьте файл или сессию.", "error");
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
  }, [toast, trackId]);

  return (
    <>
      {children}
      <audio ref={audioRef} preload="metadata" className="audio-engine" />
    </>
  );
}
