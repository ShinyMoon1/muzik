import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { AlertCircle, RefreshCw } from "lucide-react";

import AppLayout from "./app/AppLayout";
import { AuthProvider, useAuth } from "./features/auth/AuthProvider";
import { FavoritesProvider } from "./features/favorites/FavoritesProvider";
import { PlayerProvider } from "./features/player/PlayerProvider";
import { ThemeProvider } from "./features/theme/ThemeProvider";
import { ToastProvider } from "./features/toast/ToastProvider";
import AdminPage from "./pages/AdminPage";
import FavoritesPage from "./pages/FavoritesPage";
import ForgotPasswordPage from "./pages/ForgotPasswordPage";
import HistoryPage from "./pages/HistoryPage";
import HomePage from "./pages/HomePage";
import LibraryPage from "./pages/LibraryPage";
import LoginPage from "./pages/LoginPage";
import PlaylistDetailPage from "./pages/PlaylistDetailPage";
import PlaylistsPage from "./pages/PlaylistsPage";
import ProfilePage from "./pages/ProfilePage";
import RegisterPage from "./pages/RegisterPage";
import ResetPasswordPage from "./pages/ResetPasswordPage";
import SearchPage from "./pages/SearchPage";
import VerifyEmailPage from "./pages/VerifyEmailPage";

function Splash() {
  return (
    <div className="splash" role="status" aria-label="Загрузка">
      <div className="splash-bars" aria-hidden="true">
        <span />
        <span />
        <span />
        <span />
      </div>
    </div>
  );
}

function BootError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="boot-error" role="alert">
      <span className="boot-error-icon" aria-hidden="true">
        <AlertCircle size={26} />
      </span>
      <h1>Нет связи с сервером</h1>
      <p className="muted">{message}</p>
      <button type="button" className="button primary" onClick={onRetry}>
        <RefreshCw size={16} /> Повторить
      </button>
    </div>
  );
}

function Protected({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const location = useLocation();
  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  }
  return <>{children}</>;
}

function AdminOnly({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  if (user?.role !== "admin") return <Navigate to="/" replace />;
  return <>{children}</>;
}

function Shell() {
  const { user, loading, bootError, retryBoot } = useAuth();

  if (loading) return <Splash />;
  if (bootError) return <BootError message={bootError} onRetry={retryBoot} />;

  return (
    <Routes>
      <Route
        path="/login"
        element={user ? <Navigate to="/" replace /> : <LoginPage />}
      />
      <Route
        path="/register"
        element={user ? <Navigate to="/" replace /> : <RegisterPage />}
      />
      <Route path="/verify-email" element={<VerifyEmailPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />

      <Route
        element={
          <Protected>
            <AppLayout />
          </Protected>
        }
      >
        <Route index element={<HomePage />} />
        <Route path="/search" element={<SearchPage />} />
        <Route path="/library" element={<LibraryPage />} />
        <Route path="/playlists" element={<PlaylistsPage />} />
        <Route path="/playlists/:playlistId" element={<PlaylistDetailPage />} />
        <Route path="/history" element={<HistoryPage />} />
        <Route path="/favorites" element={<FavoritesPage />} />
        <Route path="/profile" element={<ProfilePage />} />
        <Route
          path="/admin"
          element={
            <AdminOnly>
              <AdminPage />
            </AdminOnly>
          }
        />
      </Route>

      <Route path="*" element={<Navigate to={user ? "/" : "/login"} replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <ThemeProvider>
          <FavoritesProvider>
            <PlayerProvider>
              <Shell />
            </PlayerProvider>
          </FavoritesProvider>
        </ThemeProvider>
      </AuthProvider>
    </ToastProvider>
  );
}
