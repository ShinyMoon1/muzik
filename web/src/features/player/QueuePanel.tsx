import { useEffect, useRef } from "react";
import { ListMusic, Play, Trash2, X } from "lucide-react";

import { useFocusTrap } from "../../components/useFocusTrap";
import { formatTime } from "../../utils/format";
import { Cover } from "../library/Cover";
import { usePlayerStore } from "./playerStore";

export function QueuePanel() {
  const open = usePlayerStore((state) => state.queueOpen);
  const queue = usePlayerStore((state) => state.queue);
  const currentIndex = usePlayerStore((state) => state.currentIndex);
  const isPlaying = usePlayerStore((state) => state.isPlaying);
  const toggleQueue = usePlayerStore((state) => state.toggleQueue);
  const clearQueue = usePlayerStore((state) => state.clearQueue);
  const playAtIndex = usePlayerStore((state) => state.playAtIndex);
  const removeFromQueue = usePlayerStore((state) => state.removeFromQueue);
  const panelRef = useRef<HTMLElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  useFocusTrap(open, panelRef);

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") toggleQueue();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, toggleQueue]);

  if (!open) return null;

  return (
    <>
      <button
        type="button"
        className="queue-backdrop"
        aria-label="Закрыть очередь"
        onClick={toggleQueue}
      />
      <aside
        className="queue-panel"
        role="dialog"
        aria-modal="true"
        aria-label="Очередь воспроизведения"
        ref={panelRef}
      >
        <header className="queue-head">
          <div>
            <p className="eyebrow">Сейчас играет</p>
            <h2>Очередь</h2>
          </div>
          <div className="queue-head-actions">
            {queue.length > 0 && (
              <button type="button" className="button ghost small" onClick={clearQueue}>
                Очистить
              </button>
            )}
            <button
              type="button"
              className="icon-button"
              onClick={toggleQueue}
              aria-label="Закрыть"
              ref={closeRef}
            >
              <X size={18} />
            </button>
          </div>
        </header>

        {queue.length === 0 ? (
          <div className="queue-empty">
            <ListMusic size={32} aria-hidden="true" />
            <p>Очередь пуста</p>
            <span className="muted small">
              Нажмите Play на треке или добавьте его в очередь кнопкой со списком.
            </span>
          </div>
        ) : (
          <ul className="queue-list">
            {queue.map((track, index) => {
              const current = index === currentIndex;
              return (
                <li key={`${track.id}-${index}`} className={current ? "is-current" : ""}>
                  <button
                    type="button"
                    className="queue-item"
                    onClick={() => playAtIndex(index)}
                  >
                    <span className="queue-index" aria-hidden="true">
                      {current && isPlaying ? (
                        <span className="playing-bars" />
                      ) : (
                        <Play size={13} fill="currentColor" />
                      )}
                    </span>
                    <Cover trackId={track.id} coverUrl={track.cover_url} size="sm" />
                    <span className="queue-info">
                      <span className="queue-title" title={track.title}>
                        {track.title}
                      </span>
                      <span className="queue-artist" title={track.artist}>
                        {track.artist || "Без исполнителя"}
                      </span>
                    </span>
                    <span className="muted small tabular">{formatTime(track.duration_ms)}</span>
                  </button>
                  <button
                    type="button"
                    className="icon-button queue-remove"
                    onClick={() => removeFromQueue(index)}
                    aria-label={`Убрать «${track.title}» из очереди`}
                  >
                    <Trash2 size={15} />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </aside>
    </>
  );
}
