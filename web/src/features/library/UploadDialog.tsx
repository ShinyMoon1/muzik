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

type UploadStatus = "queued" | "uploading" | "done" | "error";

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
  useFocusTrap(open, dialogRef);

  const busy = items.some((item) => item.status === "queued" || item.status === "uploading");

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) closeUpload();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, busy, closeUpload]);

  const patchItem = (id: number, patch: Partial<UploadItem>) => {
    setItems((current) =>
      current.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    );
  };

  const uploadOne = async (item: UploadItem) => {
    patchItem(item.id, { status: "uploading", progress: 0 });
    try {
      const track = await uploadTrack(item.file, (fraction) => {
        patchItem(item.id, { progress: fraction });
      });
      patchItem(item.id, { status: "done", progress: 1, track });
      emitLibraryChanged();
      toast(`«${track.title}» добавлен в библиотеку`, "success");
    } catch (error) {
      const message =
        error instanceof ApiError || error instanceof Error
          ? error.message
          : "Не удалось загрузить файл";
      patchItem(item.id, { status: "error", error: message });
      emitLibraryChanged();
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
    chainRef.current = chainRef.current.then(async () => {
      for (const item of accepted) {
        await uploadOne(item);
      }
    });
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragActive(false);
    if (busy) return;
    enqueue(Array.from(event.dataTransfer.files));
  };

  const done = items.filter((item) => item.status === "done").length;
  const failed = items.filter((item) => item.status === "error").length;

  if (!open) return null;

  return (
    <div className="modal-layer" role="presentation">
      <div className="modal-backdrop" onClick={() => !busy && closeUpload()} />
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
            disabled={busy}
            aria-label="Закрыть"
            ref={closeRef}
          >
            <X size={18} />
          </button>
        </div>

        <div
          className={`dropzone ${dragActive ? "drag-active" : ""} ${busy ? "is-busy" : ""}`}
          onDragOver={(event) => {
            event.preventDefault();
            if (!busy) setDragActive(true);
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
            disabled={busy}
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
            {busy ? "Дождитесь окончания загрузки" : "Можно выбрать несколько файлов сразу"}
          </p>
        </div>

        {items.length > 0 && (
          <div className="upload-list">
            <div className="upload-summary">
              <span>
                {done > 0 && `Готово: ${done}`}
                {done > 0 && failed > 0 && " · "}
                {failed > 0 && `Ошибок: ${failed}`}
                {done === 0 && failed === 0 && "В очереди…"}
              </span>
              {!busy && (
                <button
                  type="button"
                  className="button ghost small"
                  onClick={() => setItems([])}
                >
                  Очистить список
                </button>
              )}
            </div>
            <ul>
              {items.map((item) => (
                <li key={item.id} className={`upload-item status-${item.status}`}>
                  <span className="upload-icon" aria-hidden="true">
                    {item.status === "queued" && <Music2 size={16} />}
                    {item.status === "uploading" && <Loader2 size={16} className="spin" />}
                    {item.status === "done" && <CheckCircle2 size={16} />}
                    {item.status === "error" && <AlertCircle size={16} />}
                  </span>
                  <span className="upload-meta">
                    <span className="upload-name" title={item.file.name}>
                      {item.file.name}
                    </span>
                    <span className="muted small">
                      {formatBytes(item.file.size)}
                      {item.status === "error" && item.error ? ` · ${item.error}` : ""}
                    </span>
                    {item.status === "uploading" && (
                      <span
                        className="progress-track"
                        role="progressbar"
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={Math.round(item.progress * 100)}
                      >
                        <span style={{ width: `${Math.max(2, item.progress * 100)}%` }} />
                      </span>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="modal-actions">
          <span className="muted small">Esc — закрыть</span>
          <button
            type="button"
            className="button ghost"
            onClick={closeUpload}
            disabled={busy}
          >
            {busy ? "Загрузка…" : "Готово"}
          </button>
        </div>
      </div>
    </div>
  );
}
