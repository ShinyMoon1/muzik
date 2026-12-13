import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import {
  ApiError,
  api,
  currentAuthEpoch,
  invalidateAuthEpoch,
  onUnauthorized,
} from "../../api/client";
import type { User } from "../../api/types";
import { usePlayerStore } from "../player/playerStore";
import { useUiStore } from "../ui/uiStore";

type AuthContextValue = {
  user: User | null;
  loading: boolean;
  bootError: string | null;
  login: (identifier: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  retryBoot: () => void;
  setUser: (user: User | null) => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

function errorMessage(cause: unknown, fallback: string): string {
  return cause instanceof Error && cause.message ? cause.message : fallback;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [bootError, setBootError] = useState<string | null>(null);
  const [bootAttempt, setBootAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setBootError(null);
    api
      .me()
      .then((payload) => {
        if (!cancelled) setUser(payload.user);
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        if (cause instanceof ApiError && cause.status === 401) {
          // No valid session is a normal logged-out state, not an error.
          setUser(null);
          return;
        }
        // A 502/offline/timeout must not look like a logout; offer a retry.
        setBootError(errorMessage(cause, "Не удалось проверить сессию"));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [bootAttempt]);

  useEffect(
    () =>
      onUnauthorized((epoch) => {
        // A 401 from a request sent before the current login belongs to the
        // previous session; acting on it would log the new session out.
        if (epoch !== currentAuthEpoch()) return;
        setUser(null);
        usePlayerStore.getState().setPlaying(false);
        useUiStore.getState().closeUpload();
      }),
    [],
  );

  const login = useCallback(async (identifier: string, password: string) => {
    const payload = await api.login(identifier, password);
    // Invalidate 401s from requests that started before this session.
    invalidateAuthEpoch();
    setBootError(null);
    setUser(payload.user);
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.logout();
    } catch (cause) {
      // A 401 means the session is already gone; anything else means the
      // cookie may still be valid, so keep the UI logged in and report it.
      if (!(cause instanceof ApiError && cause.status === 401)) {
        throw cause;
      }
    }
    invalidateAuthEpoch();
    setUser(null);
    usePlayerStore.getState().reset();
    useUiStore.getState().closeUpload();
  }, []);

  const retryBoot = useCallback(() => {
    setBootAttempt((attempt) => attempt + 1);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({ user, loading, bootError, login, logout, retryBoot, setUser }),
    [user, loading, bootError, login, logout, retryBoot],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return context;
}
