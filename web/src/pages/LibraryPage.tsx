import { useEffect, useRef, useState } from "react";
import { AlertCircle, Disc3, Loader2, Search, Upload, X } from "lucide-react";

import { api } from "../api/client";
import type { Track } from "../api/types";
import { EmptyState } from "../components/EmptyState";
import { TrackList } from "../features/library/TrackList";
import { onLibraryChanged } from "../features/library/libraryEvents";
import { useUiStore } from "../features/ui/uiStore";
import { pluralRu } from "../utils/format";

type SortMode = "newest" | "title" | "artist";

const PAGE_SIZE = 100;

export default function LibraryPage() {
  const openUpload = useUiStore((state) => state.openUpload);
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [sort, setSort] = useState<SortMode>("newest");
  const [tracks, setTracks] = useState<Track[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const requestKey = `${debounced}|${sort}`;
  const requestKeyRef = useRef(requestKey);
  requestKeyRef.current = requestKey;

  useEffect(() => onLibraryChanged(() => setVersion((current) => current + 1)), []);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(query.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    api
      .tracks({ q: debounced, sort, limit: PAGE_SIZE, offset: 0 })
      .then((payload) => {
        if (!alive) return;
        setTracks(payload.tracks);
        setTotal(payload.total);
      })
      .catch((cause: unknown) => {
        if (!alive) return;
        setError(
          cause instanceof Error ? cause.message : "Не удалось загрузить библиотеку",
        );
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [debounced, sort, version]);

  const loadMore = async () => {
    if (loading || loadingMore) return;
    const snapshotKey = requestKeyRef.current;
    setLoadingMore(true);
    try {
      const payload = await api.tracks({
        q: debounced,
        sort,
        limit: PAGE_SIZE,
        offset: tracks.length,
      });
      if (snapshotKey !== requestKeyRef.current) return;
      setTracks((current) => {
        const known = new Set(current.map((track) => track.id));
        return [...current, ...payload.tracks.filter((track) => !known.has(track.id))];
      });
      setTotal(payload.total);
    } catch (cause) {
      if (snapshotKey === requestKeyRef.current) {
        setError(cause instanceof Error ? cause.message : "Не удалось загрузить ещё");
      }
    } finally {
      setLoadingMore(false);
    }
  };

  const searching = debounced.length > 0;
  const showSkeleton = loading && tracks.length === 0 && !error;

  return (
    <div className="page library-page">
      <header className="page-hero">
        <div className="hero-icon" aria-hidden="true">
          <Disc3 size={52} />
        </div>
        <div>
          <p className="eyebrow">Личная коллекция</p>
          <h1>Моя музыка</h1>
          <p className="muted">
            {total} {pluralRu(total, ["трек", "трека", "треков"])}
            {searching ? ` по запросу «${debounced}»` : " в библиотеке"}
          </p>
        </div>
      </header>

      <div className="toolbar">
        <label className="search-field">
          <Search size={18} aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Поиск: название, исполнитель, альбом"
            aria-label="Поиск по библиотеке"
            autoComplete="off"
          />
          {query && (
            <button
              type="button"
              className="icon-button small"
              onClick={() => setQuery("")}
              aria-label="Очистить поиск"
            >
              <X size={15} />
            </button>
          )}
        </label>

        <label className="sort-field">
          <span className="muted small">Сортировка</span>
          <select
            value={sort}
            onChange={(event) => setSort(event.target.value as SortMode)}
            aria-label="Сортировка треков"
          >
            <option value="newest">Сначала новые</option>
            <option value="title">По названию</option>
            <option value="artist">По исполнителю</option>
          </select>
        </label>

        <button type="button" className="button primary" onClick={openUpload}>
          <Upload size={17} aria-hidden="true" />
          Загрузить
        </button>
      </div>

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
        loading={showSkeleton}
        empty={
          error ? null : searching ? (
            <EmptyState
              icon={<Search size={30} />}
              title="Ничего не найдено"
              text={`По запросу «${debounced}» нет треков. Попробуйте другое слово или очистите поиск.`}
              action={
                <button type="button" className="button ghost" onClick={() => setQuery("")}>
                  Очистить поиск
                </button>
              }
            />
          ) : (
            <EmptyState
              icon={<Disc3 size={34} />}
              title="Библиотека пока пуста"
              text="Загрузите свои MP3 — теги, обложки и длительность подтянутся автоматически."
              action={
                <button type="button" className="button primary" onClick={openUpload}>
                  <Upload size={17} aria-hidden="true" />
                  Загрузить первые треки
                </button>
              }
            />
          )
        }
      />

      {tracks.length > 0 && (
        <div className="list-footer">
          <span className="muted small">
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
