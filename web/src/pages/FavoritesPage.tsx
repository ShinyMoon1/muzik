import { useEffect, useState } from "react";
import { AlertCircle, Heart, Play, Search } from "lucide-react";
import { Link } from "react-router-dom";

import { api } from "../api/client";
import type { Track } from "../api/types";
import { EmptyState } from "../components/EmptyState";
import { TrackList } from "../features/library/TrackList";
import { onLibraryChanged } from "../features/library/libraryEvents";
import { usePlayerStore } from "../features/player/playerStore";
import { pluralRu } from "../utils/format";

export default function FavoritesPage() {
  const [tracks, setTracks] = useState<Track[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => onLibraryChanged(() => setVersion((current) => current + 1)), []);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    api
      .favorites(500, 0)
      .then((payload) => {
        if (!alive) return;
        setTracks(payload.tracks);
        setTotal(payload.total);
      })
      .catch((cause: unknown) => {
        if (!alive) return;
        setError(
          cause instanceof Error ? cause.message : "Не удалось загрузить избранное",
        );
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [version]);

  const playAll = () => {
    if (tracks.length > 0) {
      usePlayerStore.getState().playQueue(tracks, 0);
    }
  };

  return (
    <div className="page favorites-page">
      <header className="page-hero favorites-hero">
        <div className="hero-icon heart-hero" aria-hidden="true">
          <Heart size={48} fill="currentColor" />
        </div>
        <div>
          <p className="eyebrow">Плейлист</p>
          <h1>Избранное</h1>
          <p className="muted">
            {total} {pluralRu(total, ["трек", "трека", "треков"])} · только для вас
          </p>
          {tracks.length > 0 && (
            <button type="button" className="button primary play-all" onClick={playAll}>
              <Play size={17} fill="currentColor" aria-hidden="true" />
              Играть все
            </button>
          )}
        </div>
      </header>

      {error && (
        <div className="error-panel" role="alert">
          <AlertCircle size={18} aria-hidden="true" />
          <span>{error}</span>
          <button
            type="button"
            className="button ghost small"
            onClick={() => setVersion((current) => current + 1)}
          >
            Повторить
          </button>
        </div>
      )}

      <TrackList
        tracks={tracks}
        loading={loading && tracks.length === 0 && !error}
        empty={
          error ? null : (
            <EmptyState
              icon={<Heart size={32} />}
              title="В избранном пусто"
              text="Нажмите на сердечко у трека в библиотеке — он появится здесь."
              action={
                <Link className="button ghost" to="/">
                  <Search size={16} aria-hidden="true" />
                  Перейти в библиотеку
                </Link>
              }
            />
          )
        }
      />
    </div>
  );
}
