import { useEffect, useState } from "react";
import { ListMusic, Loader2, Plus } from "lucide-react";

import { api } from "../../api/client";
import type { Playlist, Track } from "../../api/types";
import { Modal } from "../../components/Modal";
import { useToast } from "../toast/ToastProvider";

type AddToPlaylistDialogProps = {
  track: Track | null;
  onClose: () => void;
};

export function AddToPlaylistDialog({ track, onClose }: AddToPlaylistDialogProps) {
  const open = track !== null;
  const { toast } = useToast();
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setName("");
    api
      .playlists("mine")
      .then((payload) => {
        if (!cancelled) setPlaylists(payload.playlists);
      })
      .catch(() => {
        if (!cancelled) toast("Не удалось загрузить плейлисты", "error");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, toast]);

  const add = async (playlist: Playlist, createNew = false) => {
    if (!track) return;
    setBusyId(playlist.id);
    try {
      await api.addPlaylistTrack(playlist.id, track.id);
      toast(`«${track.title}» добавлен в «${playlist.name}»`, "success");
      onClose();
    } catch (error) {
      toast(
        error instanceof Error ? error.message : "Не удалось добавить трек",
        "error",
      );
    } finally {
      setBusyId(null);
      if (createNew) setCreating(false);
    }
  };

  const createAndAdd = async () => {
    if (!track) return;
    const trimmed = name.trim();
    if (!trimmed) return;
    setCreating(true);
    try {
      const created = await api.createPlaylist({ name: trimmed });
      setPlaylists((current) => [created.playlist, ...current]);
      await add(created.playlist, true);
    } catch (error) {
      toast(error instanceof Error ? error.message : "Не удалось создать плейлист", "error");
      setCreating(false);
    }
  };

  return (
    <Modal
      open={open}
      title="Добавить в плейлист"
      subtitle={track ? `«${track.title}»` : undefined}
      onClose={onClose}
    >
      {loading ? (
        <p className="muted center-row">
          <Loader2 size={18} className="spin" /> Загрузка…
        </p>
      ) : (
        <>
          {playlists.length === 0 ? (
            <p className="muted">У вас пока нет плейлистов. Создайте первый ниже.</p>
          ) : (
            <ul className="picker-list">
              {playlists.map((playlist) => (
                <li key={playlist.id}>
                  <button
                    type="button"
                    className="picker-item"
                    onClick={() => void add(playlist)}
                    disabled={busyId !== null || creating}
                  >
                    <span className="picker-icon" aria-hidden="true">
                      <ListMusic size={18} />
                    </span>
                    <span className="picker-info">
                      <span>{playlist.name}</span>
                      <span className="muted small">
                        {playlist.track_count} треков ·{" "}
                        {playlist.is_public ? "публичный" : "личный"}
                      </span>
                    </span>
                    {busyId === playlist.id && <Loader2 size={16} className="spin" />}
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="inline-create">
            <input
              className="input"
              value={name}
              maxLength={100}
              placeholder="Новый плейлист…"
              onChange={(event) => setName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") void createAndAdd();
              }}
              aria-label="Название нового плейлиста"
            />
            <button
              type="button"
              className="button primary"
              onClick={() => void createAndAdd()}
              disabled={!name.trim() || creating}
            >
              {creating ? <Loader2 size={16} className="spin" /> : <Plus size={16} />}
              Создать
            </button>
          </div>
        </>
      )}
    </Modal>
  );
}
