import { useState, type CSSProperties, type ReactNode } from "react";
import { Clock3 } from "lucide-react";

import { api } from "../../api/client";
import type { Track } from "../../api/types";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { useAuth } from "../auth/AuthProvider";
import { useFavorites } from "../favorites/FavoritesProvider";
import { usePlayerStore } from "../player/playerStore";
import { useToast } from "../toast/ToastProvider";
import { emitLibraryChanged } from "./libraryEvents";
import { AddToPlaylistDialog } from "../playlists/AddToPlaylistDialog";
import { TrackRow } from "./TrackRow";

type TrackListProps = {
  tracks: Track[];
  loading?: boolean;
  empty?: ReactNode;
  onRemoveTrack?: (track: Track) => void;
  removeLabel?: string;
  onMoveTrack?: (fromIndex: number, toIndex: number) => void;
};

export function TrackList({
  tracks,
  loading = false,
  empty = null,
  onRemoveTrack,
  removeLabel,
  onMoveTrack,
}: TrackListProps) {
  const { user } = useAuth();
  const { isFavorite, isPending, toggleFavorite } = useFavorites();
  const { toast } = useToast();
  const currentTrackId = usePlayerStore(
    (state) => state.queue[state.currentIndex]?.id ?? null,
  );
  const isPlaying = usePlayerStore((state) => state.isPlaying);
  const [pendingDelete, setPendingDelete] = useState<Track | null>(null);
  const [pickerTrack, setPickerTrack] = useState<Track | null>(null);
  const [deleting, setDeleting] = useState(false);
  const canManage = user?.role === "admin";
  // Each row shows heart / add-to-playlist / add-to-queue plus optional
  // remove + reorder + admin delete. Reserve the widest row so all rows keep
  // the same column alignment instead of letting actions overlap duration.
  const actionCount =
    3 + (canManage ? 1 : 0) + (onRemoveTrack ? 1 : 0) + (onMoveTrack ? 2 : 0);
  const listStyle = {
    "--actions-width": `${actionCount * 35}px`,
  } as CSSProperties;

  if (loading) {
    return (
      <div className="track-list" aria-busy="true" aria-label="Загрузка треков">
        {Array.from({ length: 6 }, (_, index) => (
          <div className="track-row skeleton-row" key={index}>
            <span className="skeleton skeleton-cover" />
            <span className="skeleton-lines">
              <span className="skeleton skeleton-line w-60" />
              <span className="skeleton skeleton-line w-40" />
            </span>
          </div>
        ))}
      </div>
    );
  }

  if (tracks.length === 0) {
    return <>{empty}</>;
  }

  const play = (track: Track, index: number) => {
    const state = usePlayerStore.getState();
    const current = state.queue[state.currentIndex];
    if (current?.id === track.id) {
      state.togglePlay();
      return;
    }
    state.playQueue(tracks, index);
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      await api.deleteTrack(pendingDelete.id);
      usePlayerStore.getState().removeTrackById(pendingDelete.id);
      emitLibraryChanged();
      toast(`«${pendingDelete.title}» удалён`, "success");
      setPendingDelete(null);
    } catch (error) {
      toast(error instanceof Error ? error.message : "Не удалось удалить трек", "error");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <div className="track-list" style={listStyle}>
        <div className="track-list-head" aria-hidden="true">
          <span className="head-main">
            <span className="head-index">#</span>
            <span className="head-cover" />
            <span>Название</span>
            <span className="head-album">Альбом</span>
          </span>
          <span className="head-duration">
            <Clock3 size={15} />
          </span>
          <span className="head-actions" />
        </div>
        {tracks.map((track, index) => (
          <TrackRow
            key={track.id}
            track={track}
            index={index}
            isCurrent={currentTrackId === track.id}
            isPlaying={isPlaying}
            isFavorite={isFavorite(track.id)}
            favoritePending={isPending(track.id)}
            canManage={canManage}
            onPlay={() => play(track, index)}
            onToggleFavorite={() => void toggleFavorite(track.id)}
            onAddToQueue={() => {
              usePlayerStore.getState().addToQueue(track);
              toast(`«${track.title}» добавлен в очередь`, "info");
            }}
            onAddToPlaylist={() => setPickerTrack(track)}
            onDelete={() => setPendingDelete(track)}
            onRemove={onRemoveTrack ? () => onRemoveTrack(track) : undefined}
            removeLabel={removeLabel}
            onMoveUp={
              onMoveTrack && index > 0
                ? () => onMoveTrack(index, index - 1)
                : undefined
            }
            onMoveDown={
              onMoveTrack && index < tracks.length - 1
                ? () => onMoveTrack(index, index + 1)
                : undefined
            }
          />
        ))}
      </div>

      <ConfirmDialog
        open={pendingDelete !== null}
        title="Удалить трек?"
        message={
          pendingDelete
            ? `«${pendingDelete.title}» будет удалён из библиотеки и с диска. Это действие нельзя отменить.`
            : ""
        }
        busy={deleting}
        onConfirm={() => void confirmDelete()}
        onCancel={() => !deleting && setPendingDelete(null)}
      />

      <AddToPlaylistDialog track={pickerTrack} onClose={() => setPickerTrack(null)} />
    </>
  );
}
