import {
  Heart,
  ListMusic,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useState } from "react";

import { useFavorites } from "../favorites/FavoritesProvider";
import { formatTime } from "../../utils/format";
import { Cover } from "../library/Cover";
import { useCurrentTrack, usePlayerStore } from "./playerStore";

export function PlayerBar() {
  const track = useCurrentTrack();
  const isPlaying = usePlayerStore((state) => state.isPlaying);
  const currentTime = usePlayerStore((state) => state.currentTime);
  const duration = usePlayerStore((state) => state.duration);
  const volume = usePlayerStore((state) => state.volume);
  const muted = usePlayerStore((state) => state.muted);
  const repeat = usePlayerStore((state) => state.repeat);
  const shuffle = usePlayerStore((state) => state.shuffle);
  const queueLength = usePlayerStore((state) => state.queue.length);
  const queueOpen = usePlayerStore((state) => state.queueOpen);

  const togglePlay = usePlayerStore((state) => state.togglePlay);
  const next = usePlayerStore((state) => state.next);
  const prev = usePlayerStore((state) => state.prev);
  const seek = usePlayerStore((state) => state.seek);
  const setVolume = usePlayerStore((state) => state.setVolume);
  const toggleMute = usePlayerStore((state) => state.toggleMute);
  const toggleShuffle = usePlayerStore((state) => state.toggleShuffle);
  const cycleRepeat = usePlayerStore((state) => state.cycleRepeat);
  const toggleQueue = usePlayerStore((state) => state.toggleQueue);

  const { isFavorite, isPending, toggleFavorite } = useFavorites();

  const durationMs = duration > 0 ? duration : (track?.duration_ms ?? 0);
  const clampPosition = Math.min(currentTime, durationMs || 0);
  const [scrubTime, setScrubTime] = useState<number | null>(null);
  const position = scrubTime ?? clampPosition;
  const commitSeek = () => {
    if (scrubTime === null) return;
    seek(scrubTime);
    setScrubTime(null);
  };
  const repeatTitle =
    repeat === "off" ? "Повтор выключен" : repeat === "all" ? "Повтор очереди" : "Повтор трека";

  return (
    <footer className={`player ${track ? "" : "player-idle"}`}>
      <div className="player-track">
        {track ? (
          <>
            <Cover trackId={track.id} coverUrl={track.cover_url} size="md" />
            <div className="player-track-info">
              <span className="player-title" title={track.title}>
                {track.title}
              </span>
              <span className="player-artist" title={track.artist}>
                {track.artist || "Без исполнителя"}
              </span>
            </div>
            <button
              type="button"
              className={`icon-button heart ${isFavorite(track.id) ? "is-active" : ""}`}
              onClick={() => void toggleFavorite(track.id)}
              disabled={isPending(track.id)}
              aria-label={isFavorite(track.id) ? "Убрать из избранного" : "В избранное"}
              aria-pressed={isFavorite(track.id)}
            >
              <Heart size={18} fill={isFavorite(track.id) ? "currentColor" : "none"} />
            </button>
          </>
        ) : (
          <span className="player-placeholder">Выберите трек в библиотеке</span>
        )}
      </div>

      <div className="player-center">
        <div className="player-controls">
          <button
            type="button"
            className={`icon-button ${shuffle ? "is-active" : ""}`}
            onClick={toggleShuffle}
            aria-label="Перемешать"
            aria-pressed={shuffle}
            title="Перемешать"
          >
            <Shuffle size={17} />
          </button>
          <button
            type="button"
            className="icon-button"
            onClick={prev}
            disabled={!track}
            aria-label="Предыдущий трек"
            title="Предыдущий"
          >
            <SkipBack size={19} fill="currentColor" />
          </button>
          <button
            type="button"
            className="play-button"
            onClick={togglePlay}
            disabled={!track}
            aria-label={isPlaying ? "Пауза" : "Играть"}
            title={isPlaying ? "Пауза" : "Играть"}
          >
            {isPlaying ? (
              <Pause size={19} fill="currentColor" />
            ) : (
              <Play size={19} fill="currentColor" />
            )}
          </button>
          <button
            type="button"
            className="icon-button"
            onClick={() => next(false)}
            disabled={!track}
            aria-label="Следующий трек"
            title="Следующий"
          >
            <SkipForward size={19} fill="currentColor" />
          </button>
          <button
            type="button"
            className={`icon-button ${repeat !== "off" ? "is-active" : ""}`}
            onClick={cycleRepeat}
            aria-label={repeatTitle}
            aria-pressed={repeat !== "off"}
            title={repeatTitle}
          >
            {repeat === "one" ? <Repeat1 size={17} /> : <Repeat size={17} />}
          </button>
        </div>

        <div className="player-progress">
          <span className="tabular time">{formatTime(position)}</span>
          <input
            type="range"
            className="range"
            min={0}
            max={Math.max(durationMs, 1)}
            step={500}
            value={position}
            onChange={(event) => setScrubTime(Number(event.target.value))}
            onPointerUp={commitSeek}
            onPointerCancel={() => setScrubTime(null)}
            onKeyUp={commitSeek}
            onBlur={commitSeek}
            disabled={!track || durationMs <= 0}
            aria-label="Позиция трека"
            aria-valuetext={`${formatTime(position)} из ${formatTime(durationMs)}`}
          />
          <span className="tabular time">{formatTime(durationMs)}</span>
        </div>
      </div>

      <div className="player-side">
        <button
          type="button"
          className={`icon-button queue-toggle ${queueOpen ? "is-active" : ""}`}
          onClick={toggleQueue}
          aria-label="Очередь воспроизведения"
          aria-expanded={queueOpen}
          title="Очередь"
        >
          <ListMusic size={18} />
          {queueLength > 0 && <span className="queue-badge">{queueLength}</span>}
        </button>
        <button
          type="button"
          className="icon-button"
          onClick={toggleMute}
          aria-label={muted ? "Включить звук" : "Выключить звук"}
          title={muted ? "Включить звук" : "Выключить звук"}
        >
          {muted || volume === 0 ? <VolumeX size={18} /> : <Volume2 size={18} />}
        </button>
        <input
          type="range"
          className="range volume-range"
          min={0}
          max={1}
          step={0.01}
          value={muted ? 0 : volume}
          onChange={(event) => setVolume(Number(event.target.value))}
          aria-label="Громкость"
        />
      </div>
    </footer>
  );
}
