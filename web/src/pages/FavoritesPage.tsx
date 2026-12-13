import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Heart, Loader2, Play, RefreshCw, Search } from "lucide-react";

import { api } from "../api/client";
import type { Track } from "../api/types";
import { EmptyState } from "../components/EmptyState";
import { PageHeader } from "../components/PageHeader";
import { TrackList } from "../features/library/TrackList";
import { useFavorites } from "../features/favorites/FavoritesProvider";
import { usePlayerStore } from "../features/player/playerStore";
import { pluralRu } from "../utils/format";

const PAGE_SIZE = 100;
const QUEUE_BATCH = 500;

export default function FavoritesPage() {
  const { ids } = useFavorites();
  const [tracks, setTracks] = useState<Track[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [queuing, setQueuing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const payload = await api.favorites(PAGE_SIZE, 0);
      setTracks(payload.tracks);
      setTotal(payload.total);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось загрузить избранное");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, version]);

  // The favorites provider refreshes its id set on every toggle; reload the
  // full list when it changes so rows disappear immediately.
  useEffect(() => {
    setVersion((current) => current + 1);
  }, [ids]);

  const loadMore = async () => {
    if (loading || loadingMore) return;
    setLoadingMore(true);
    try {
      const payload = await api.favorites(PAGE_SIZE, tracks.length);
      setTracks((current) => {
        const known = new Set(current.map((track) => track.id));
        return [...current, ...payload.tracks.filter((track) => !known.has(track.id))];
      });
      setTotal(payload.total);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось загрузить ещё");
    } finally {
      setLoadingMore(false);
    }
  };

  const playAll = async () => {
    if (tracks.length === 0 || queuing) return;
    if (tracks.length >= total) {
      usePlayerStore.getState().playQueue(tracks, 0);
      return;
    }
    setQueuing(true);
    setError(null);
    try {
      const all = [...tracks];
      while (all.length < total) {
        const payload = await api.favorites(QUEUE_BATCH, all.length);
        if (payload.tracks.length === 0) break;
        const known = new Set(all.map((track) => track.id));
        const fresh = payload.tracks.filter((track) => !known.has(track.id));
        if (fresh.length === 0) break;
        all.push(...fresh);
      }
      usePlayerStore.getState().playQueue(all, 0);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось подготовить очередь");
    } finally {
      setQueuing(false);
    }
  };

  return (
    <div className="page">
      <PageHeader
        eyebrow="Только для вас"
        title="Избранное"
        subtitle={
          total > 0
            ? `${total} ${pluralRu(total, ["трек", "трека", "треков"])} · сохраняются в вашем аккаунте`
            : "Треки, отмеченные сердечком, всегда под рукой."
        }
        actions={
          <button
            type="button"
            className="button primary"
            onClick={() => void playAll()}
            disabled={tracks.length === 0 || queuing}
          >
            {queuing ? (
              <Loader2 size={16} className="spin" aria-hidden="true" />
            ) : (
              <Play size={16} fill="currentColor" aria-hidden="true" />
            )}
            {queuing ? "Готовим очередь…" : "Играть все"}
          </button>
        }
      />

      {error && (
        <div className="panel error-panel" role="alert">
          <p>{error}</p>
          <button type="button" className="button ghost" onClick={() => void load()}>
            <RefreshCw size={16} /> Повторить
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
                <Link className="button ghost" to="/library">
                  <Search size={16} aria-hidden="true" />
                  Перейти в библиотеку
                </Link>
              }
            />
          )
        }
      />

      {tracks.length > 0 && (
        <div className="list-footer">
          <span className="muted small" aria-live="polite">
            Показано {tracks.length} из {total}
          </span>
          {tracks.length < total && (
            <button
              type="button"
              className="button ghost"
              onClick={() => void loadMore()}
              disabled={loading || loadingMore}
            >
              {loadingMore && <Loader2 size={16} className="spin" aria-hidden="true" />}
              {loadingMore ? "Загружаем…" : "Показать ещё"}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
