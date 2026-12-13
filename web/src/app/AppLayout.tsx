import { useEffect, useRef, useState, type FormEvent } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  Heart,
  History,
  House,
  Library,
  ListMusic,
  LogOut,
  Moon,
  Search,
  ShieldCheck,
  Sun,
  Upload,
} from "lucide-react";

import { Avatar } from "../components/Avatar";
import { useAuth } from "../features/auth/AuthProvider";
import { UploadDialog } from "../features/library/UploadDialog";
import { PlayerBar } from "../features/player/PlayerBar";
import { QueuePanel } from "../features/player/QueuePanel";
import { useTheme } from "../features/theme/ThemeProvider";
import { useToast } from "../features/toast/ToastProvider";
import { useUiStore } from "../features/ui/uiStore";

const NAV = [
  { to: "/", label: "Главная", icon: House, end: true },
  { to: "/search", label: "Поиск", icon: Search },
  { to: "/library", label: "Библиотека", icon: Library },
  { to: "/playlists", label: "Плейлисты", icon: ListMusic },
  { to: "/history", label: "История", icon: History },
  { to: "/favorites", label: "Избранное", icon: Heart },
];

const MOBILE_NAV = [
  { to: "/", label: "Главная", icon: House, end: true },
  { to: "/search", label: "Поиск", icon: Search },
  { to: "/library", label: "Библиотека", icon: Library },
  { to: "/playlists", label: "Плейлисты", icon: ListMusic },
  { to: "/history", label: "История", icon: History },
  { to: "/favorites", label: "Избранное", icon: Heart },
];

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

export default function AppLayout() {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { toast } = useToast();
  const openUpload = useUiStore((state) => state.openUpload);
  const navigate = useNavigate();
  const location = useLocation();
  const [query, setQuery] = useState("");
  const searchRef = useRef<HTMLInputElement | null>(null);

  // Keep the topbar input in sync with the search page URL.
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    setQuery(location.pathname === "/search" ? (params.get("q") ?? "") : "");
  }, [location.pathname, location.search]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      event.preventDefault();
      searchRef.current?.focus();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  const submitSearch = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = query.trim();
    navigate(trimmed ? `/search?q=${encodeURIComponent(trimmed)}` : "/search");
  };

  const signOut = async () => {
    try {
      await logout();
      navigate("/login");
    } catch (error) {
      toast(error instanceof Error ? error.message : "Не удалось выйти", "error");
    }
  };

  const displayName = user?.display_name || user?.username || "";

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <NavLink to="/" className="sidebar-brand" aria-label="muzik — на главную">
          <BrandMark />
          <span>muzik</span>
        </NavLink>

        <nav className="side-nav" aria-label="Основная навигация">
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) => `side-link ${isActive ? "is-active" : ""}`}
            >
              <item.icon size={19} aria-hidden="true" />
              <span>{item.label}</span>
            </NavLink>
          ))}
          {user?.role === "admin" && (
            <NavLink
              to="/admin"
              className={({ isActive }) => `side-link ${isActive ? "is-active" : ""}`}
            >
              <ShieldCheck size={19} aria-hidden="true" />
              <span>Админ-панель</span>
            </NavLink>
          )}
        </nav>

        <button type="button" className="sidebar-upload" onClick={openUpload}>
          <Upload size={17} aria-hidden="true" />
          Загрузить трек
        </button>

        <div className="sidebar-foot">
          <NavLink to="/profile" className="side-user">
            <Avatar name={displayName} size="sm" />
            <span className="side-user-info">
              <span className="side-user-name" title={displayName}>
                {displayName}
              </span>
              <span className="side-user-role">
                {user?.role === "admin" ? "Администратор" : "Слушатель"}
              </span>
            </span>
          </NavLink>
          <div className="side-user-actions">
            <button
              type="button"
              className="icon-button"
              onClick={toggleTheme}
              aria-label={theme === "dark" ? "Светлая тема" : "Тёмная тема"}
              title={theme === "dark" ? "Светлая тема" : "Тёмная тема"}
            >
              {theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}
            </button>
            <button
              type="button"
              className="icon-button"
              onClick={() => void signOut()}
              aria-label="Выйти"
              title="Выйти"
            >
              <LogOut size={17} />
            </button>
          </div>
        </div>
      </aside>

      <div className="main-shell">
        <header className="topbar">
          <form className="search-box" onSubmit={submitSearch} role="search">
            <Search size={17} aria-hidden="true" />
            <input
              ref={searchRef}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Треки, исполнители, альбомы…"
              aria-label="Поиск по библиотеке"
            />
            <kbd aria-hidden="true">/</kbd>
          </form>

          <div className="topbar-actions">
            <button
              type="button"
              className="button primary topbar-upload"
              onClick={openUpload}
            >
              <Upload size={16} />
              <span>Загрузить</span>
            </button>
            <button
              type="button"
              className="icon-button topbar-theme"
              onClick={toggleTheme}
              aria-label={theme === "dark" ? "Светлая тема" : "Тёмная тема"}
            >
              {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            <NavLink to="/profile" className="topbar-avatar" aria-label="Профиль">
              <Avatar name={displayName} size="sm" />
            </NavLink>
          </div>
        </header>

        <main className="content">
          <Outlet />
        </main>
      </div>

      <nav className="mobile-nav" aria-label="Мобильная навигация">
        {MOBILE_NAV.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) => `mobile-link ${isActive ? "is-active" : ""}`}
          >
            <item.icon size={20} aria-hidden="true" />
            <span>{item.label}</span>
          </NavLink>
        ))}
      </nav>

      <PlayerBar />
      <QueuePanel />
      <UploadDialog />
    </div>
  );
}
