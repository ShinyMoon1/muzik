import { useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CheckCircle2, Eye, EyeOff, Loader2, KeyRound } from "lucide-react";

import { api } from "../api/client";
import { AuthShell } from "../components/AuthShell";

export default function ResetPasswordPage() {
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (password !== confirm) {
      setError("Пароли не совпадают");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.resetPassword(token, password);
      setDone(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось сменить пароль");
    } finally {
      setBusy(false);
    }
  };

  if (!token) {
    return (
      <AuthShell
        title="Ссылка недействительна"
        subtitle="В ссылке нет токена восстановления."
        footer={
          <p>
            <Link to="/forgot-password">Запросить новую ссылку</Link>
          </p>
        }
      >
        <div className="auth-note danger">
          <KeyRound size={26} aria-hidden="true" />
          <p>Запросите восстановление пароля ещё раз — старая ссылка не подойдёт.</p>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Новый пароль"
      subtitle="После смены пароля все сессии будут завершены."
      footer={
        <p>
          <Link to="/login">Вернуться ко входу</Link>
        </p>
      }
    >
      {done ? (
        <>
          <div className="auth-note success">
            <CheckCircle2 size={28} aria-hidden="true" />
            <p>Пароль обновлён. Войдите с новым паролем.</p>
          </div>
          <Link to="/login" className="button primary wide">
            Войти
          </Link>
        </>
      ) : (
        <form className="auth-form" onSubmit={submit}>
          <label className="field">
            <span>Новый пароль</span>
            <span className="input-with-action">
              <input
                className="input"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="new-password"
                required
                minLength={10}
                maxLength={256}
                autoFocus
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
            <span className="field-hint">Минимум 10 символов.</span>
          </label>

          <label className="field">
            <span>Повторите пароль</span>
            <input
              className="input"
              type={showPassword ? "text" : "password"}
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
              autoComplete="new-password"
              required
              minLength={10}
              maxLength={256}
            />
          </label>

          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}

          <button type="submit" className="button primary wide" disabled={busy}>
            {busy ? <Loader2 size={17} className="spin" /> : <KeyRound size={17} />}
            Сохранить пароль
          </button>
        </form>
      )}
    </AuthShell>
  );
}
