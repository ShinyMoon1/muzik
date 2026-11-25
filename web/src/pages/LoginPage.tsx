import { useState, type FormEvent } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { Eye, EyeOff, Loader2, LogIn } from "lucide-react";

import { useAuth } from "../features/auth/AuthProvider";

export default function LoginPage() {
  const { user, loading, login } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (loading) {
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

  if (user) {
    return <Navigate to="/" replace />;
  }

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      await login(username.trim(), password);
      navigate("/", { replace: true });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось войти");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login-screen">
      <div className="login-card">
        <div className="login-brand">
          <span className="brand-mark" aria-hidden="true">
            <span />
            <span />
            <span />
            <span />
          </span>
          <span className="brand-name">muzik</span>
        </div>

        <h1>Вход в библиотеку</h1>
        <p className="muted">Личный сервер музыки. Только для администратора.</p>

        <form onSubmit={submit} className="login-form" noValidate>
          <div className="field">
            <label htmlFor="login-username">Имя пользователя</label>
            <input
              id="login-username"
              name="username"
              type="text"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              autoComplete="username"
              placeholder="admin"
              autoFocus
              required
              maxLength={64}
            />
          </div>

          <div className="field">
            <label htmlFor="login-password">Пароль</label>
            <div className="password-field">
              <input
                id="login-password"
                name="password"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="current-password"
                required
                maxLength={256}
              />
              <button
                type="button"
                className="icon-button"
                onClick={() => setShowPassword((current) => !current)}
                aria-label={showPassword ? "Скрыть пароль" : "Показать пароль"}
              >
                {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
          </div>

          {error && (
            <div className="login-error" role="alert">
              {error}
            </div>
          )}

          <button
            type="submit"
            className="button primary login-submit"
            disabled={busy || !username.trim() || !password}
          >
            {busy ? (
              <Loader2 size={17} className="spin" aria-hidden="true" />
            ) : (
              <LogIn size={17} aria-hidden="true" />
            )}
            {busy ? "Входим…" : "Войти"}
          </button>
        </form>

        <p className="login-note muted small">
          Аккаунт создаётся на сервере:{" "}
          <code>python -m app.cli create-admin</code>
        </p>
      </div>
    </div>
  );
}
