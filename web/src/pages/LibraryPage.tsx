import { useCallback, useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Library, Loader2, RefreshCw, Upload } from "lucide-react";

import { api } from "../api/client";
import type { Stats, TrackList as TrackListResponse } from "../api/types";
import { EmptyState } from "../components/EmptyState";
import { PageHeader } from "../components/PageHeader";
import { TrackList } from "../features/library/TrackList";
import { useLibrarySignal } from "../features/library/useLibrarySignal";
import { useUiStore } from "../features/ui/uiStore";
import { formatBytes, pluralRu } from "../utils/format";

const PAGE_SIZE = 50;

const SORTS = [
  { value: "newest", label: "Новые" },
  { value: "title", label: "По названию" },
  { value: "artist", label: "По исполнителю" },
  { value: "duration", label: "По длительности" },
  { value: "year", label: "По году" },
];

export default function LibraryPage() {
  const openUpload = useUiStore((state) => state.openUpload);
  const signal = useLibrarySignal();
  const [sort, setSort] = useState("newest");
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState<TrackListResponse | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [tracks, summary] = await Promise.all([
        api.tracks({ sort, limit: PAGE_SIZE, offset }),
        api.stats(),
      ]);
      setData(tracks);
      setStats(summary);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось загрузить библиотеку");
    } finally {
      setLoading(false);
    }
  }, [sort, offset]);

  useEffect(() => {
    void load();
  }, [load, signal]);

  useEffect(() => {
    setOffset(0);
  }, [sort]);

  return (
    <div className="page">
      <PageHeader
        eyebrow="Общая библиотека"
        title="Библиотека"
        subtitle={
          stats
            ? `${stats.tracks} ${pluralRu(stats.tracks, [
                "трек",
                "трека",
                "треков",
              ])} · ${formatBytes(stats.total_bytes)} · ${stats.users} ${pluralRu(stats.users, [
                "слушатель",
                "слушателя",
                "слушателей",
              ])}`
            : "Все треки, загруженные пользователями muzik."
        }
        actions={
          <button type="button" className="button primary" onClick={openUpload}>
            <Upload size={16} /> Загрузить трек
          </button>
        }
      />

      <div className="toolbar">
        <div className="chip-row" aria-label="Сортировка">
          {SORTS.map((item) => (
            <button
              key={item.value}
              type="button"
              className={`chip ${sort === item.value ? "is-active" : ""}`}
              onClick={() => setSort(item.value)}
            >
              {item.label}
            </button>
          ))}
        </div>
        {data && (
          <span className="muted small">
            {data.total} {pluralRu(data.total, ["трек", "трека", "треков"])}
          </span>
        )}
      </div>

      {error ? (
        <div className="panel error-panel" role="alert">
          <p>{error}</p>
          <button type="button" className="button ghost" onClick={() => void load()}>
            <RefreshCw size={16} /> Повторить
          </button>
        </div>
      ) : (
        <>
          <TrackList
            tracks={data?.tracks ?? []}
            loading={loading}
            empty={
              <EmptyState
                icon={<Library size={30} />}
                title="Библиотека пока пуста"
                text="Загрузите первый трек — он появится у всех слушателей."
                action={
                  <button type="button" className="button primary" onClick={openUpload}>
                    <Upload size={16} /> Загрузить трек
                  </button>
                }
              />
            }
          />

          {data && data.total > PAGE_SIZE && (
            <nav className="pagination" aria-label="Страницы библиотеки">
              <button
                type="button"
                className="button ghost"
                onClick={() => setOffset((value) => Math.max(0, value - PAGE_SIZE))}
                disabled={offset === 0 || loading}
              >
                <ChevronLeft size={16} /> Назад
              </button>
              <span className="muted small">
                {offset + 1}–{Math.min(offset + PAGE_SIZE, data.total)} из {data.total}
              </span>
              <button
                type="button"
                className="button ghost"
                onClick={() => setOffset((value) => value + PAGE_SIZE)}
                disabled={offset + PAGE_SIZE >= data.total || loading}
              >
                Вперёд <ChevronRight size={16} />
              </button>
            </nav>
          )}

          {loading && !data && (
            <p className="center-row muted">
              <Loader2 size={20} className="spin" /> Загрузка…
            </p>
          )}
        </>
      )}
    </div>
  );
}
