import { useEffect, useRef, useState, type DragEvent } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Music2,
  Upload,
  X,
} from "lucide-react";

import { ApiError, uploadTrack } from "../../api/client";
import type { Track } from "../../api/types";
import { useFocusTrap } from "../../components/useFocusTrap";
import { emitLibraryChanged } from "../library/libraryEvents";
import { useToast } from "../toast/ToastProvider";
import { useUiStore } from "../ui/uiStore";
import { formatBytes } from "../../utils/format";

type UploadStatus = "queued" | "uploading" | "done" | "error" | "canceled";

type UploadItem = {
  id: number;
  file: File;
  status: UploadStatus;
  progress: number;
  error?: string;
  track?: Track;
};

let nextItemId = 1;

function isMp3(file: File): boolean {
  return file.name.toLowerCase().endsWith(".mp3") || file.type === "audio/mpeg";
}

export function UploadDialog() {
  const open = useUiStore((state) => state.uploadOpen);
  const closeUpload = useUiStore((state) => state.closeUpload);
  const { toast } = useToast();
  const [items, setItems] = useState<UploadItem[]>([]);
  const [dragActive, setDragActive] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const chainRef = useRef<Promise<void>>(Promise.resolve());
  const controllersRef = useRef(new Map<number, AbortController>());
  const canceledRef = useRef(new Set<number>());
  const wasOpenRef = useRef(open);
  useFocusTrap(open, dialogRef);

  const busy = items.some(
    (item) => item.status === "queued" || item.status === "uploading",
  );

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeUpload();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, closeUpload]);

  useEffect(() => {
    if (!busy) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [busy]);

  // Drop finished rows when the dialog is closed and idle; keep rows that are
  // still uploading so reopening shows live progress.
  useEffect(() => {
    if (wasOpenRef.current && !open && !busy) {
      setItems([]);
    }
    wasOpenRef.current = open;
  }, [open, busy]);

  useEffect(
    () => () => {
      for (const controller of controllersRef.current.values()) {
        controller.abort();
      }
    },
    [],
  );

  const patchItem = (id: number, patch: Partial<UploadItem>) => {
    setItems((current) =>
      current.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    );
  };

  const uploadOne = async (id: number, file: File) => {
    if (canceledRef.current.has(id)) return;
    const controller = new AbortController();
    controllersRef.current.set(id, controller);
    patchItem(id, { status: "uploading", progress: 0, error: undefined });
    try {
      const track = await uploadTrack(file, {
        onProgress: (fraction) => patchItem(id, { progress: fraction }),
        signal: controller.signal,
      });
      patchItem(id, { status: "done", progress: 1, track });
      emitLibraryChanged();
      toast(`«${track.title}» добавлен в библиотеку`, "success");
    } catch (error) {
      const canceled =
        (error instanceof ApiError && error.code === "aborted") ||
        canceledRef.current.has(id);
      const message =
        error instanceof Error ? error.message : "Не удалось загрузить файл";
      patchItem(id, {
        status: canceled ? "canceled" : "error",
        error: canceled ? "Загрузка отменена" : message,
      });
    } finally {
      controllersRef.current.delete(id);
    }
  };

  const enqueue = (files: File[]) => {
    const accepted: UploadItem[] = [];
    const rejected: string[] = [];

    for (const file of files) {
      if (!isMp3(file)) {
        rejected.push(file.name);
        continue;
      }
      accepted.push({
        id: nextItemId,
        file,
        status: "queued",
        progress: 0,
      });
      nextItemId += 1;
    }

    if (rejected.length > 0) {
      toast(`Пропущены не-MP3 файлы: ${rejected.slice(0, 3).join(", ")}`, "error");
    }
    if (accepted.length === 0) return;

    setItems((current) => [...current, ...accepted]);
    const jobs = accepted.map((item) => ({ id: item.id, file: item.file }));
    chainRef.current = chainRef.current.then(async () => {
      for (const job of jobs) {
        if (canceledRef.current.has(job.id)) continue;
        await uploadOne(job.id, job.file);
      }
    });
  };

  const cancelItem = (item: UploadItem) => {
    if (item.status !== "queued" && item.status !== "uploading") return;
    canceledRef.current.add(item.id);
    controllersRef.current.get(item.id)?.abort();
    if (item.status === "queued") {
      patchItem(item.id, { status: "canceled", error: "Загрузка отменена" });
    }
  };

  const cancelAll = () => {
    for (const item of items) {
      cancelItem(item);
    }
  };

  const retryItem = (item: UploadItem) => {
    if (item.status !== "error" && item.status !== "canceled") return;
    canceledRef.current.delete(item.id);
    patchItem(item.id, { status: "queued", progress: 0, error: undefined });
    chainRef.current = chainRef.current.then(() => uploadOne(item.id, item.file));
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragActive(false);
    enqueue(Array.from(event.dataTransfer.files));
  };

  const done = items.filter((item) => item.status === "done").length;
  const failed = items.filter((item) => item.status === "error").length;
  const canceled = items.filter((item) => item.status === "canceled").length;

  if (!open) return null;

  return (
    <div className="modal-layer" role="presentation">
      <div className="modal-backdrop" onClick={closeUpload} />
      <div
        className="modal upload-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="upload-title"
        ref={dialogRef}
      >
        <div className="modal-head">
          <div>
            <h2 id="upload-title">Загрузка треков</h2>
            <p className="muted">MP3. Теги, длительность и обложки читаются автоматически.</p>
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={closeUpload}
            aria-label="Закрыть"
            ref={closeRef}
          >
            <X size={18} />
          </button>
        </div>

        <div
          className={`dropzone ${dragActive ? "drag-active" : ""}`}
          onDragOver={(event) => {
            event.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={handleDrop}
        >
          <Upload size={28} aria-hidden="true" />
          <p>Перетащите MP3 сюда</p>
          <button
            type="button"
            className="button primary"
            onClick={() => inputRef.current?.click()}
          >
            Выбрать файлы
          </button>
          <input
            ref={inputRef}
            type="file"
            accept=".mp3,audio/mpeg"
            multiple
            hidden
            onChange={(event) => {
              if (event.target.files) enqueue(Array.from(event.target.files));
              event.target.value = "";
            }}
          />
          <p className="muted small">
            {busy
              ? "Загрузка продолжится, даже если закрыть окно"
              : "Можно выбрать несколько файлов сразу"}
          </p>
        </div>

        {items.length > 0 && (
          <div className="upload-list">
            <div className="upload-summary">
              <span>
                {done > 0 && `Готово: ${done}`}
                {done > 0 && failed > 0 && " · "}
                {failed > 0 && `Ошибок: ${failed}`}
                {(done > 0 || failed > 0) && canceled > 0 && " · "}
                {canceled > 0 && `Отменено: ${canceled}`}
                {done === 0 && failed === 0 && canceled === 0 && "В очереди…"}
              </span>
              <span className="upload-summary-actions">
                {busy && (
                  <button type="button" className="button ghost small" onClick={cancelAll}>
                    Отменить все
                  </button>
                )}
                <button
                  type="button"
                  className="button ghost small"
                  onClick={() => setItems([])}
                  disabled={busy}
                >
                  Очистить список
                </button>
              </span>
            </div>
            <ul>
              {items.map((item) => (
                <li key={item.id} className={`upload-item status-${item.status}`}>
                  <span className="upload-icon" aria-hidden="true">
                    {item.status === "queued" && <Music2 size={16} />}
                    {item.status === "uploading" && <Loader2 size={16} className="spin" />}
                    {item.status === "done" && <CheckCircle2 size={16} />}
                    {(item.status === "error" || item.status === "canceled") && (
                      <AlertCircle size={16} />
                    )}
                  </span>
                  <span className="upload-meta">
                    <span className="upload-name" title={item.file.name}>
                      {item.file.name}
                    </span>
                    <span className="muted small">
                      {formatBytes(item.file.size)}
                      {item.error ? ` · ${item.error}` : ""}
                    </span>
                    {item.status === "uploading" && (
                      <span
                        className="progress-track"
                        role="progressbar"
                        aria-label={`Загрузка ${item.file.name}`}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={Math.round(item.progress * 100)}
                      >
                        <span style={{ width: `${Math.max(2, item.progress * 100)}%` }} />
                      </span>
                    )}
                  </span>
                  <span className="upload-item-actions">
                    {(item.status === "uploading" || item.status === "queued") && (
                      <button
                        type="button"
                        className="icon-button small"
                        onClick={() => cancelItem(item)}
                        aria-label={`Отменить загрузку «${item.file.name}»`}
                      >
                        <X size={15} />
                      </button>
                    )}
                    {(item.status === "error" || item.status === "canceled") && (
                      <button
                        type="button"
                        className="button ghost small"
                        onClick={() => retryItem(item)}
                      >
                        Повторить
                      </button>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="modal-actions">
          <span className="muted small">Esc — закрыть</span>
          <button type="button" className="button ghost" onClick={closeUpload}>
            {busy ? "Свернуть" : "Готово"}
          </button>
        </div>
      </div>
    </div>
  );
}
