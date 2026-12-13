import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  CalendarDays,
  Globe2,
  ListMusic,
  Loader2,
  Lock,
  Pencil,
  Play,
  RefreshCw,
  Share2,
  Trash2,
} from "lucide-react";

import { api } from "../api/client";
import type { PlaylistDetail, PlaylistInput, Track } from "../api/types";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { EmptyState } from "../components/EmptyState";
import { TrackList } from "../features/library/TrackList";
import { PlaylistFormDialog } from "../features/playlists/PlaylistFormDialog";
import { useAuth } from "../features/auth/AuthProvider";
import { usePlayerStore } from "../features/player/playerStore";
import { useToast } from "../features/toast/ToastProvider";
import { formatDate, gradientFor, pluralRu } from "../utils/format";

export default function PlaylistDetailPage() {
  const { playlistId = "" } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { toast } = useToast();
  const [detail, setDetail] = useState<PlaylistDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setDetail(await api.playlist(playlistId));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Плейлист не найден");
    } finally {
      setLoading(false);
    }
  }, [playlistId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) {
    return (
      <div className="page center-row muted">
        <Loader2 size={22} className="spin" /> Загрузка плейлиста…
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="page">
        <div className="panel error-panel" role="alert">
          <p>{error ?? "Плейлист не найден"}</p>
          <div className="center-row">
            <button type="button" className="button ghost" onClick={() => void load()}>
              <RefreshCw size={16} /> Повторить
            </button>
            <Link to="/playlists" className="button ghost">
              К плейлистам
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const { playlist, tracks } = detail;
  const canEdit = user?.role === "admin" || user?.id === playlist.owner_id;
  const totalMs = tracks.reduce((sum, track) => sum + track.duration_ms, 0);

  const update = async (input: PlaylistInput) => {
    setSaving(true);
    try {
      const updated = await api.updatePlaylist(playlist.id, input);
      setDetail(updated);
      setEditOpen(false);
      toast("Плейлист обновлён", "success");
    } catch (cause) {
      toast(cause instanceof Error ? cause.message : "Не удалось сохранить", "error");
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    setDeleting(true);
    try {
      await api.deletePlaylist(playlist.id);
      toast(`Плейлист «${playlist.name}» удалён`, "success");
      navigate("/playlists");
    } catch (cause) {
      toast(cause instanceof Error ? cause.message : "Не удалось удалить плейлист", "error");
      setDeleting(false);
    }
  };

  const removeTrack = async (track: Track) => {
    const previous = detail;
    setDetail({
      playlist: { ...playlist, track_count: Math.max(0, playlist.track_count - 1) },
      tracks: tracks.filter((item) => item.id !== track.id),
    });
    try {
      await api.removePlaylistTrack(playlist.id, track.id);
    } catch (cause) {
      setDetail(previous);
      toast(cause instanceof Error ? cause.message : "Не удалось убрать трек", "error");
    }
  };

  const moveTrack = async (from: number, to: number) => {
    if (to < 0 || to >= tracks.length) return;
    const next = [...tracks];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    setDetail({ playlist, tracks: next });
    try {
      await api.reorderPlaylist(
        playlist.id,
        next.map((item) => item.id),
      );
    } catch (cause) {
      setDetail(detail);
      toast(cause instanceof Error ? cause.message : "Не удалось изменить порядок", "error");
    }
  };

  const share = () => {
    const url = window.location.href;
    void navigator.clipboard?.writeText(url).then(
      () => toast("Ссылка на плейлист скопирована", "success"),
      () => toast("Не удалось скопировать ссылку", "error"),
    );
  };

  return (
    <div className="page playlist-detail">
      <header className="playlist-hero">
        <div
          className="playlist-hero-cover"
          style={
            playlist.cover_url
              ? undefined
              : { background: gradientFor(`playlist-${playlist.id}`) }
          }
        >
          {playlist.cover_url ? (
            <img src={playlist.cover_url} alt="" />
          ) : (
            <ListMusic size={56} aria-hidden="true" />
          )}
        </div>

        <div className="playlist-hero-copy">
          <p className="eyebrow">
            {playlist.is_public ? (
              <>
                <Globe2 size={13} /> Публичный плейлист
              </>
            ) : (
              <>
                <Lock size={13} /> Личный плейлист
              </>
            )}
          </p>
          <h1>{playlist.name}</h1>
          {playlist.description && <p className="playlist-description">{playlist.description}</p>}
          <p className="playlist-meta muted">
            {playlist.owner_name} · {tracks.length}{" "}
            {pluralRu(tracks.length, ["трек", "трека", "треков"])}
            {totalMs > 0 && ` · ${Math.max(1, Math.round(totalMs / 60_000))} мин`}
          </p>
          <p className="playlist-meta muted small">
            <CalendarDays size={13} /> Обновлён {formatDate(playlist.updated_at)}
          </p>

          <div className="playlist-actions">
            <button
              type="button"
              className="button primary"
              onClick={() => usePlayerStore.getState().playQueue(tracks, 0)}
              disabled={tracks.length === 0}
            >
              <Play size={17} fill="currentColor" /> Слушать
            </button>
            {playlist.is_public && (
              <button type="button" className="button ghost" onClick={share}>
                <Share2 size={16} /> Поделиться
              </button>
            )}
            {canEdit && (
              <>
                <button
                  type="button"
                  className="button ghost"
                  onClick={() => setEditOpen(true)}
                >
                  <Pencil size={16} /> Изменить
                </button>
                <button
                  type="button"
                  className="button ghost danger-text"
                  onClick={() => setDeleteOpen(true)}
                >
                  <Trash2 size={16} /> Удалить
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      <TrackList
        tracks={tracks}
        onRemoveTrack={canEdit ? (track) => void removeTrack(track) : undefined}
        removeLabel="Убрать из плейлиста"
        onMoveTrack={canEdit ? (from, to) => void moveTrack(from, to) : undefined}
        empty={
          <EmptyState
            icon={<ListMusic size={30} />}
            title="Плейлист пуст"
            text="Добавляйте треки из библиотеки: нажмите на иконку папки рядом с треком."
            action={
              <Link to="/library" className="button primary">
                Перейти в библиотеку
              </Link>
            }
          />
        }
      />

      <PlaylistFormDialog
        open={editOpen}
        playlist={playlist}
        busy={saving}
        onClose={() => setEditOpen(false)}
        onSubmit={update}
      />

      <ConfirmDialog
        open={deleteOpen}
        title="Удалить плейлист?"
        message={`«${playlist.name}» будет удалён. Треки останутся в библиотеке.`}
        busy={deleting}
        onConfirm={() => void remove()}
        onCancel={() => !deleting && setDeleteOpen(false)}
      />
    </div>
  );
}
