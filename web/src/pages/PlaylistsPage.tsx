import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ListMusic, Loader2, Plus, RefreshCw } from "lucide-react";

import { api } from "../api/client";
import type { Playlist, PlaylistInput } from "../api/types";
import { EmptyState } from "../components/EmptyState";
import { PageHeader } from "../components/PageHeader";
import { PlaylistCard } from "../components/PlaylistCard";
import { PlaylistFormDialog } from "../features/playlists/PlaylistFormDialog";
import { useLibrarySignal } from "../features/library/useLibrarySignal";
import { useToast } from "../features/toast/ToastProvider";

type Scope = "mine" | "public";

export default function PlaylistsPage() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const signal = useLibrarySignal();
  const [scope, setScope] = useState<Scope>("mine");
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const payload = await api.playlists(scope);
      setPlaylists(payload.playlists);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось загрузить плейлисты");
    } finally {
      setLoading(false);
    }
  }, [scope]);

  useEffect(() => {
    void load();
  }, [load, signal]);

  const create = async (input: PlaylistInput) => {
    setCreating(true);
    try {
      const created = await api.createPlaylist(input);
      toast(`Плейлист «${created.playlist.name}» создан`, "success");
      setCreateOpen(false);
      navigate(`/playlists/${created.playlist.id}`);
    } catch (cause) {
      toast(cause instanceof Error ? cause.message : "Не удалось создать плейлист", "error");
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="page">
      <PageHeader
        eyebrow="Коллекции"
        title="Плейлисты"
        subtitle="Личные подборки и публичные плейлисты других слушателей."
        actions={
          <button type="button" className="button primary" onClick={() => setCreateOpen(true)}>
            <Plus size={16} /> Создать плейлист
          </button>
        }
      />

      <div className="segmented" role="tablist" aria-label="Тип плейлистов">
        <button
          type="button"
          role="tab"
          aria-selected={scope === "mine"}
          className={scope === "mine" ? "is-active" : ""}
          onClick={() => setScope("mine")}
        >
          Мои плейлисты
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={scope === "public"}
          className={scope === "public" ? "is-active" : ""}
          onClick={() => setScope("public")}
        >
          Публичные
        </button>
      </div>

      {error ? (
        <div className="panel error-panel" role="alert">
          <p>{error}</p>
          <button type="button" className="button ghost" onClick={() => void load()}>
            <RefreshCw size={16} /> Повторить
          </button>
        </div>
      ) : loading ? (
        <p className="center-row muted">
          <Loader2 size={20} className="spin" /> Загрузка…
        </p>
      ) : playlists.length === 0 ? (
        <EmptyState
          icon={<ListMusic size={30} />}
          title={scope === "mine" ? "Плейлистов пока нет" : "Публичных плейлистов нет"}
          text={
            scope === "mine"
              ? "Создайте подборку и добавляйте в неё треки из библиотеки."
              : "Как только кто-то откроет свой плейлист для всех, он появится здесь."
          }
          action={
            scope === "mine" ? (
              <button
                type="button"
                className="button primary"
                onClick={() => setCreateOpen(true)}
              >
                <Plus size={16} /> Создать плейлист
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="card-grid playlist-grid">
          {playlists.map((playlist) => (
            <PlaylistCard key={playlist.id} playlist={playlist} />
          ))}
        </div>
      )}

      <PlaylistFormDialog
        open={createOpen}
        busy={creating}
        onClose={() => setCreateOpen(false)}
        onSubmit={create}
      />
    </div>
  );
}
