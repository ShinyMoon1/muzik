import { Heart, ListPlus, Pause, Play, Trash2 } from "lucide-react";

import type { Track } from "../../api/types";
import { formatTime } from "../../utils/format";
import { Cover } from "./Cover";

type TrackRowProps = {
  track: Track;
  index: number;
  isCurrent: boolean;
  isPlaying: boolean;
  isFavorite: boolean;
  favoritePending: boolean;
  onPlay: () => void;
  onToggleFavorite: () => void;
  onAddToQueue: () => void;
  onDelete: () => void;
};

export function TrackRow({
  track,
  index,
  isCurrent,
  isPlaying,
  isFavorite,
  favoritePending,
  onPlay,
  onToggleFavorite,
  onAddToQueue,
  onDelete,
}: TrackRowProps) {
  return (
    <div
      className={`track-row ${isCurrent ? "is-current" : ""} ${
        isCurrent && isPlaying ? "is-playing" : ""
      }`}
    >
      <button
        type="button"
        className="track-row-main"
        onClick={onPlay}
        aria-label={`${isPlaying && isCurrent ? "Пауза" : "Играть"}: ${track.title}`}
      >
        <span className="track-index" aria-hidden="true">
          <span className="index-number">{String(index + 1).padStart(2, "0")}</span>
          <span className="index-icon">
            {isCurrent && isPlaying ? <Pause size={14} /> : <Play size={14} />}
          </span>
          {isCurrent && isPlaying && <span className="playing-bars" />}
        </span>
        <Cover trackId={track.id} coverUrl={track.cover_url} size="md" />
        <span className="track-info">
          <span className="track-title" title={track.title}>
            {track.title}
          </span>
          <span className="track-artist" title={track.artist || "Без исполнителя"}>
            {track.artist || "Без исполнителя"}
          </span>
        </span>
        <span className="track-album" title={track.album}>
          {track.album}
        </span>
      </button>

      <span className="track-duration tabular">{formatTime(track.duration_ms)}</span>

      <div className="track-actions">
        <button
          type="button"
          className={`icon-button heart ${isFavorite ? "is-active" : ""}`}
          onClick={onToggleFavorite}
          disabled={favoritePending}
          aria-label={isFavorite ? "Убрать из избранного" : "В избранное"}
          aria-pressed={isFavorite}
        >
          <Heart size={16} fill={isFavorite ? "currentColor" : "none"} />
        </button>
        <button
          type="button"
          className="icon-button"
          onClick={onAddToQueue}
          aria-label={`Добавить в очередь: ${track.title}`}
        >
          <ListPlus size={16} />
        </button>
        <button
          type="button"
          className="icon-button danger-hover"
          onClick={onDelete}
          aria-label={`Удалить трек: ${track.title}`}
        >
          <Trash2 size={16} />
        </button>
      </div>
    </div>
  );
}
