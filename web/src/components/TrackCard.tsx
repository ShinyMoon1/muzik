import { Play } from "lucide-react";

import type { Track } from "../api/types";
import { Cover } from "../features/library/Cover";

type TrackCardProps = {
  track: Track;
  onPlay: () => void;
};

export function TrackCard({ track, onPlay }: TrackCardProps) {
  return (
    <article className="track-card">
      <button
        type="button"
        className="track-card-art"
        onClick={onPlay}
        aria-label={`Играть: ${track.title}`}
      >
        <Cover trackId={track.id} coverUrl={track.cover_url} size="lg" />
        <span className="track-card-play" aria-hidden="true">
          <Play size={20} fill="currentColor" />
        </span>
      </button>
      <div className="track-card-body">
        <span className="track-card-title" title={track.title}>
          {track.title}
        </span>
        <span className="track-card-artist" title={track.artist || "Без исполнителя"}>
          {track.artist || "Без исполнителя"}
        </span>
        {(track.genre || track.release_year) && (
          <span className="track-card-meta">
            {[track.genre, track.release_year].filter(Boolean).join(" · ")}
          </span>
        )}
      </div>
    </article>
  );
}
