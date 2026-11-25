import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import { api } from "../../api/client";
import { emitLibraryChanged, onLibraryChanged } from "../library/libraryEvents";
import { useToast } from "../toast/ToastProvider";

type FavoritesContextValue = {
  ids: ReadonlySet<string>;
  isFavorite: (trackId: string) => boolean;
  isPending: (trackId: string) => boolean;
  toggleFavorite: (trackId: string) => Promise<void>;
};

const FavoritesContext = createContext<FavoritesContextValue | null>(null);

export function FavoritesProvider({ children }: { children: ReactNode }) {
  const { toast } = useToast();
  const [ids, setIds] = useState<Set<string>>(() => new Set());
  const [pending, setPending] = useState<Set<string>>(() => new Set());

  const refresh = useCallback(() => {
    api
      .favoriteIds()
      .then((payload) => setIds(new Set(payload.ids)))
      .catch(() => {
        // A toast here would be noisy on every reconnect; the page shows its own error state.
      });
  }, []);

  useEffect(() => {
    refresh();
    return onLibraryChanged(refresh);
  }, [refresh]);

  const markPending = useCallback((trackId: string, active: boolean) => {
    setPending((current) => {
      const next = new Set(current);
      if (active) next.add(trackId);
      else next.delete(trackId);
      return next;
    });
  }, []);

  const toggleFavorite = useCallback(
    async (trackId: string) => {
      const wasFavorite = ids.has(trackId);
      setIds((current) => {
        const next = new Set(current);
        if (wasFavorite) next.delete(trackId);
        else next.add(trackId);
        return next;
      });
      markPending(trackId, true);
      try {
        if (wasFavorite) await api.removeFavorite(trackId);
        else await api.addFavorite(trackId);
        emitLibraryChanged();
      } catch (error) {
        setIds((current) => {
          const next = new Set(current);
          if (wasFavorite) next.add(trackId);
          else next.delete(trackId);
          return next;
        });
        toast(
          error instanceof Error ? error.message : "Не удалось обновить избранное",
          "error",
        );
      } finally {
        markPending(trackId, false);
      }
    },
    [ids, markPending, toast],
  );

  const value = useMemo<FavoritesContextValue>(
    () => ({
      ids,
      isFavorite: (trackId) => ids.has(trackId),
      isPending: (trackId) => pending.has(trackId),
      toggleFavorite,
    }),
    [ids, pending, toggleFavorite],
  );

  return <FavoritesContext.Provider value={value}>{children}</FavoritesContext.Provider>;
}

export function useFavorites(): FavoritesContextValue {
  const context = useContext(FavoritesContext);
  if (!context) {
    throw new Error("useFavorites must be used inside FavoritesProvider");
  }
  return context;
}
