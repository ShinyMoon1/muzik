import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { api } from "../../api/client";
import { useAuth } from "../auth/AuthProvider";
import {
  emitFavoritesChanged,
  onLibraryChanged,
} from "../library/libraryEvents";
import { useToast } from "../toast/ToastProvider";

type FavoritesContextValue = {
  ids: ReadonlySet<string>;
  isFavorite: (trackId: string) => boolean;
  isPending: (trackId: string) => boolean;
  toggleFavorite: (trackId: string) => Promise<void>;
};

const FavoritesContext = createContext<FavoritesContextValue | null>(null);

export function FavoritesProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const [ids, setIds] = useState<Set<string>>(() => new Set());
  const [pending, setPending] = useState<Set<string>>(() => new Set());
  const refreshSeq = useRef(0);

  const refresh = useCallback(() => {
    const requestId = ++refreshSeq.current;
    api
      .favoriteIds()
      .then((payload) => {
        if (requestId === refreshSeq.current) setIds(new Set(payload.ids));
      })
      .catch(() => {
        // A toast here would be noisy on every reconnect; the page shows its own error state.
      });
  }, []);

  useEffect(() => {
    if (!user) {
      setIds(new Set());
      return;
    }
    refresh();
    return onLibraryChanged(refresh);
  }, [refresh, user?.id]);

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
      // A refresh started before this toggle holds a pre-toggle snapshot.
      refreshSeq.current += 1;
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
        emitFavoritesChanged();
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
