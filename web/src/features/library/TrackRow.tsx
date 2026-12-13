import {
  ArrowDown,
  ArrowUp,
  FolderPlus,
  Heart,
  ListPlus,
  Pause,
  Play,
  Trash2,
  X,
} from "lucide-react";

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
  canManage: boolean;
  onPlay: () => void;
  onToggleFavorite: () => void;
  onAddToQueue: () => void;
  onAddToPlaylist: () => void;
  onDelete: () => void;
  onRemove?: () => void;
  removeLabel?: string;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
};

export function TrackRow({
  track,
  index,
  isCurrent,
  isPlaying,
  isFavorite,
  favoritePending,
  canManage,
  onPlay,
  onToggleFavorite,
  onAddToQueue,
  onAddToPlaylist,
  onDelete,
  onRemove,
  removeLabel = "Убрать из плейлиста",
  onMoveUp,
  onMoveDown,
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
            {track.genre && <span className="track-genre"> · {track.genre}</span>}
          </span>
        </span>
        <span className="track-album" title={track.album}>
          {track.album || (track.release_year ? String(track.release_year) : "")}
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
          className="icon-button action-secondary"
          onClick={onAddToPlaylist}
          aria-label={`Добавить в плейлист: ${track.title}`}
          title="В плейлист"
        >
          <FolderPlus size={16} />
        </button>
        <button
          type="button"
          className="icon-button action-secondary"
          onClick={onAddToQueue}
          aria-label={`Добавить в очередь: ${track.title}`}
          title="В очередь"
        >
          <ListPlus size={16} />
        </button>
        {onMoveUp && (
          <button
            type="button"
            className="icon-button action-secondary action-reorder"
            onClick={onMoveUp}
            aria-label={`Выше: ${track.title}`}
            title="Выше"
          >
            <ArrowUp size={16} />
          </button>
        )}
        {onMoveDown && (
          <button
            type="button"
            className="icon-button action-secondary action-reorder"
            onClick={onMoveDown}
            aria-label={`Ниже: ${track.title}`}
            title="Ниже"
          >
            <ArrowDown size={16} />
          </button>
        )}
        {onRemove && (
          <button
            type="button"
            className="icon-button action-secondary"
            onClick={onRemove}
            aria-label={`${removeLabel}: ${track.title}`}
            title={removeLabel}
          >
            <X size={16} />
          </button>
        )}
        {canManage && (
          <button
            type="button"
            className="icon-button danger-hover action-manage"
            onClick={onDelete}
            aria-label={`Удалить трек: ${track.title}`}
            title="Удалить"
          >
            <Trash2 size={16} />
          </button>
        )}
      </div>
    </div>
  );
}
