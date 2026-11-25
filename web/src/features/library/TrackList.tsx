import { useState, type ReactNode } from "react";
import { Clock3 } from "lucide-react";

import { api } from "../../api/client";
import type { Track } from "../../api/types";
import { ConfirmDialog } from "../../components/ConfirmDialog";
import { useFavorites } from "../favorites/FavoritesProvider";
import { usePlayerStore } from "../player/playerStore";
import { useToast } from "../toast/ToastProvider";
import { emitLibraryChanged } from "./libraryEvents";
import { TrackRow } from "./TrackRow";

type TrackListProps = {
  tracks: Track[];
  loading?: boolean;
  empty?: ReactNode;
};

export function TrackList({ tracks, loading = false, empty = null }: TrackListProps) {
  const { isFavorite, isPending, toggleFavorite } = useFavorites();
  const { toast } = useToast();
  const currentTrackId = usePlayerStore(
    (state) => state.queue[state.currentIndex]?.id ?? null,
  );
  const isPlaying = usePlayerStore((state) => state.isPlaying);
  const [pendingDelete, setPendingDelete] = useState<Track | null>(null);
  const [deleting, setDeleting] = useState(false);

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
      <div className="track-list">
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
            onPlay={() => play(track, index)}
            onToggleFavorite={() => void toggleFavorite(track.id)}
            onAddToQueue={() => {
              usePlayerStore.getState().addToQueue(track);
              toast(`«${track.title}» добавлен в очередь`, "info");
            }}
            onDelete={() => setPendingDelete(track)}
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
    </>
  );
}
