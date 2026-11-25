import { Navigate, Route, Routes } from "react-router-dom";

import AppLayout from "./app/AppLayout";
import { AuthProvider, useAuth } from "./features/auth/AuthProvider";
import { FavoritesProvider } from "./features/favorites/FavoritesProvider";
import { PlayerProvider } from "./features/player/PlayerProvider";
import { ToastProvider } from "./features/toast/ToastProvider";
import FavoritesPage from "./pages/FavoritesPage";
import LibraryPage from "./pages/LibraryPage";
import LoginPage from "./pages/LoginPage";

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

function ProtectedLayout() {
  const { user, loading } = useAuth();

  if (loading) return <Splash />;
  if (!user) return <Navigate to="/login" replace />;

  return (
    <FavoritesProvider>
      <PlayerProvider>
        <AppLayout />
      </PlayerProvider>
    </FavoritesProvider>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route element={<ProtectedLayout />}>
            <Route index element={<LibraryPage />} />
            <Route path="favorites" element={<FavoritesPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </ToastProvider>
  );
}
