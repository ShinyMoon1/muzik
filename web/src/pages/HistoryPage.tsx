import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  History,
  ListPlus,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  Trash2,
} from "lucide-react";

import { api } from "../api/client";
import type { HistoryItem, HistoryList } from "../api/types";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { Cover } from "../features/library/Cover";
import { EmptyState } from "../components/EmptyState";
import { PageHeader } from "../components/PageHeader";
import { usePlayerStore } from "../features/player/playerStore";
import { useToast } from "../features/toast/ToastProvider";
import { formatRelative, formatTime, pluralRu } from "../utils/format";

export default function HistoryPage() {
  const { toast } = useToast();
  const [data, setData] = useState<HistoryList | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [clearOpen, setClearOpen] = useState(false);
  const [clearing, setClearing] = useState(false);
  const currentTrackId = usePlayerStore(
    (state) => state.queue[state.currentIndex]?.id ?? null,
  );
  const isPlaying = usePlayerStore((state) => state.isPlaying);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(await api.history(200, 0));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось загрузить историю");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const items = data?.items ?? [];

  const play = (item: HistoryItem, index: number) => {
    const state = usePlayerStore.getState();
    const current = state.queue[state.currentIndex];
    if (current?.id === item.track.id) {
      state.togglePlay();
      return;
    }
    state.playQueue(
      items.map((entry) => entry.track),
      index,
    );
  };

  const clear = async () => {
    setClearing(true);
    try {
      await api.clearHistory();
      setData({ items: [], total: 0 });
      setClearOpen(false);
      toast("История прослушиваний очищена", "success");
    } catch (cause) {
      toast(cause instanceof Error ? cause.message : "Не удалось очистить историю", "error");
    } finally {
      setClearing(false);
    }
  };

  return (
    <div className="page">
      <PageHeader
        eyebrow="Вы слушали"
        title="История"
        subtitle={
          data
            ? `${data.total} ${pluralRu(data.total, [
                "трек",
                "трека",
                "треков",
              ])} в вашей истории. Она видна только вам.`
            : "Последние прослушанные треки."
        }
        actions={
          <>
            <button
              type="button"
              className="button primary"
              onClick={() => usePlayerStore.getState().playQueue(items.map((item) => item.track), 0)}
              disabled={items.length === 0}
            >
              <Play size={16} fill="currentColor" /> Слушать всё
            </button>
            <button
              type="button"
              className="button ghost danger-text"
              onClick={() => setClearOpen(true)}
              disabled={items.length === 0}
            >
              <Trash2 size={16} /> Очистить
            </button>
          </>
        }
      />

      {error ? (
        <div className="panel error-panel" role="alert">
          <p>{error}</p>
          <button type="button" className="button ghost" onClick={() => void load()}>
            <RefreshCw size={16} /> Повторить
          </button>
        </div>
      ) : loading ? (
        <p className="center-row muted">
          <Loader2 size={20} className="spin" /> Загрузка истории…
        </p>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<History size={32} />}
          title="История пока пуста"
          text="Включите любой трек — он появится здесь, а рекомендации станут точнее."
          action={
            <Link to="/library" className="button primary">
              Перейти в библиотеку
            </Link>
          }
        />
      ) : (
        <div className="history-list">
          {items.map((item, index) => {
            const current = currentTrackId === item.track.id;
            return (
              <div
                key={item.track.id}
                className={`history-row ${current ? "is-current" : ""}`}
              >
                <button
                  type="button"
                  className="history-main"
                  onClick={() => play(item, index)}
                  aria-label={`${current && isPlaying ? "Пауза" : "Играть"}: ${item.track.title}`}
                >
                  <span className="history-index tabular" aria-hidden="true">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <Cover
                    trackId={item.track.id}
                    coverUrl={item.track.cover_url}
                    size="md"
                  />
                  <span className="track-info">
                    <span className="track-title" title={item.track.title}>
                      {item.track.title}
                    </span>
                    <span
                      className="track-artist"
                      title={item.track.artist || "Без исполнителя"}
                    >
                      {item.track.artist || "Без исполнителя"}
                      {item.track.genre && (
                        <span className="track-genre"> · {item.track.genre}</span>
                      )}
                    </span>
                  </span>
                  <span className="history-time muted small">
                    {formatRelative(item.last_played_at)}
                  </span>
                  <span className="history-count muted small">
                    {item.play_count}{" "}
                    {pluralRu(item.play_count, ["прослушивание", "прослушивания", "прослушиваний"])}
                  </span>
                  <span className="history-duration tabular muted small">
                    {formatTime(item.track.duration_ms)}
                  </span>
                  <span className="history-state" aria-hidden="true">
                    {current && isPlaying ? (
                      <Pause size={16} />
                    ) : (
                      <Play size={16} fill="currentColor" />
                    )}
                  </span>
                </button>
                <button
                  type="button"
                  className="icon-button action-secondary"
                  onClick={() => {
                    usePlayerStore.getState().addToQueue(item.track);
                    toast(`«${item.track.title}» добавлен в очередь`, "info");
                  }}
                  aria-label={`Добавить в очередь: ${item.track.title}`}
                  title="В очередь"
                >
                  <ListPlus size={16} />
                </button>
              </div>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={clearOpen}
        title="Очистить историю?"
        message="Все записи о прослушиваниях будут удалены. Это не влияет на избранное и плейлисты."
        confirmLabel="Очистить"
        busy={clearing}
        onConfirm={() => void clear()}
        onCancel={() => !clearing && setClearOpen(false)}
      />
    </div>
  );
}
