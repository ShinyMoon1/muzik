import { useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Eye, EyeOff, Loader2, LogIn } from "lucide-react";

import { AuthShell } from "../components/AuthShell";
import { useAuth } from "../features/auth/AuthProvider";

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const requested = (location.state as { from?: unknown } | null)?.from;
  const destination =
    typeof requested === "string" &&
    requested.startsWith("/") &&
    !requested.startsWith("/login")
      ? requested
      : "/";

  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await login(identifier, password);
      navigate(destination, { replace: true });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось войти");
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell
      title="Вход в muzik"
      subtitle="Введите логин или email и пароль."
      footer={
        <p>
          Нет аккаунта? <Link to="/register">Зарегистрироваться</Link>
        </p>
      }
    >
      <form className="auth-form" onSubmit={submit}>
        <label className="field">
          <span>Логин или email</span>
          <input
            className="input"
            value={identifier}
            onChange={(event) => setIdentifier(event.target.value)}
            autoComplete="username"
            required
            maxLength={254}
            autoFocus
          />
        </label>

        <label className="field">
          <span>Пароль</span>
          <span className="input-with-action">
            <input
              className="input"
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="current-password"
              required
              maxLength={256}
            />
            <button
              type="button"
              className="icon-button input-action"
              onClick={() => setShowPassword((value) => !value)}
              aria-label={showPassword ? "Скрыть пароль" : "Показать пароль"}
            >
              {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </span>
        </label>

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}

        <button type="submit" className="button primary wide" disabled={busy}>
          {busy ? <Loader2 size={17} className="spin" /> : <LogIn size={17} />}
          Войти
        </button>

        <Link to="/forgot-password" className="auth-inline-link">
          Забыли пароль?
        </Link>
      </form>
    </AuthShell>
  );
}
