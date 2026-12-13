import { Globe2, ListMusic, Lock } from "lucide-react";
import { Link } from "react-router-dom";

import type { Playlist } from "../api/types";
import { gradientFor, pluralRu } from "../utils/format";

type PlaylistCardProps = {
  playlist: Playlist;
};

export function PlaylistCard({ playlist }: PlaylistCardProps) {
  return (
    <Link to={`/playlists/${playlist.id}`} className="playlist-card">
      <div
        className="playlist-card-cover"
        style={
          playlist.cover_url
            ? undefined
            : { background: gradientFor(`playlist-${playlist.id}`) }
        }
      >
        {playlist.cover_url ? (
          <img src={playlist.cover_url} alt="" loading="lazy" />
        ) : (
          <ListMusic size={34} aria-hidden="true" />
        )}
        <span className="playlist-visibility" aria-hidden="true">
          {playlist.is_public ? <Globe2 size={13} /> : <Lock size={13} />}
        </span>
      </div>
      <div className="playlist-card-body">
        <span className="playlist-card-title" title={playlist.name}>
          {playlist.name}
        </span>
        <span className="playlist-card-meta">
          {playlist.owner_name} · {playlist.track_count}{" "}
          {pluralRu(playlist.track_count, ["трек", "трека", "треков"])}
        </span>
      </div>
    </Link>
  );
}
