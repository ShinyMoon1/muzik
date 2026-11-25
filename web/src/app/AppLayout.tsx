import { useEffect, useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { Heart, Library, LogOut, Upload } from "lucide-react";

import { api } from "../api/client";
import type { Stats } from "../api/types";
import { useAuth } from "../features/auth/AuthProvider";
import { useFavorites } from "../features/favorites/FavoritesProvider";
import { onLibraryChanged } from "../features/library/libraryEvents";
import { UploadDialog } from "../features/library/UploadDialog";
import { PlayerBar } from "../features/player/PlayerBar";
import { QueuePanel } from "../features/player/QueuePanel";
import { useUiStore } from "../features/ui/uiStore";
import { formatBytes, pluralRu } from "../utils/format";

function BrandMark() {
  return (
    <span className="brand-mark" aria-hidden="true">
      <span />
      <span />
      <span />
      <span />
    </span>
  );
}

export function Sidebar() {
  const { user, logout } = useAuth();
  const { ids } = useFavorites();
  const openUpload = useUiStore((state) => state.openUpload);
  const [stats, setStats] = useState<Stats | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = () => {
      api
        .stats()
        .then((payload) => {
          if (!cancelled) setStats(payload);
        })
        .catch(() => {
          if (!cancelled) setStats(null);
        });
    };
    load();
    const unsubscribe = onLibraryChanged(load);
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  return (
    <aside className="sidebar">
      <div className="brand">
        <BrandMark />
        <span className="brand-name">muzik</span>
      </div>

      <nav className="sidebar-nav" aria-label="Основная навигация">
        <NavLink to="/" end aria-label="Библиотека">
          <Library size={20} aria-hidden="true" />
          <span>Библиотека</span>
        </NavLink>
        <NavLink to="/favorites" aria-label="Избранное">
          <Heart size={20} aria-hidden="true" />
          <span>Избранное</span>
          {ids.size > 0 && <em className="nav-count">{ids.size}</em>}
        </NavLink>
      </nav>

      <button
        type="button"
        className="button primary sidebar-upload"
        onClick={openUpload}
        aria-label="Загрузить MP3"
      >
        <Upload size={18} aria-hidden="true" />
        <span>Загрузить MP3</span>
      </button>

      <div className="sidebar-stats">
        <p className="eyebrow">Коллекция</p>
        {stats ? (
          <>
            <strong>
              {stats.tracks}{" "}
              {pluralRu(stats.tracks, ["трек", "трека", "треков"])}
            </strong>
            <span className="muted small">{formatBytes(stats.total_bytes)} на диске</span>
            <span className="muted small">{stats.favorites} в избранном</span>
          </>
        ) : (
          <span className="muted small">Нет данных</span>
        )}
      </div>

      <div className="sidebar-footer">
        <div className="user-chip">
          <span className="user-avatar" aria-hidden="true">
            {(user?.username ?? "?").slice(0, 1).toUpperCase()}
          </span>
          <span className="user-name" title={user?.username}>
            {user?.username}
          </span>
        </div>
        <button
          type="button"
          className="icon-button"
          onClick={() => void logout()}
          aria-label="Выйти из аккаунта"
          title="Выйти"
        >
          <LogOut size={18} />
        </button>
      </div>
    </aside>
  );
}

export default function AppLayout() {
  return (
    <div className="app">
      <div className="app-body">
        <Sidebar />
        <main className="main" id="main-content">
          <Outlet />
        </main>
      </div>
      <PlayerBar />
      <QueuePanel />
      <UploadDialog />
    </div>
  );
}
