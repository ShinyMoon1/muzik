import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Eye, EyeOff, Loader2, MailCheck, UserPlus } from "lucide-react";

import { api } from "../api/client";
import { AuthShell } from "../components/AuthShell";
import { useAuth } from "../features/auth/AuthProvider";

export default function RegisterPage() {
  const { setUser } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);
  const [resent, setResent] = useState(false);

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
      const payload = await api.register(username, email, password);
      if (payload.verification_required) {
        setPendingEmail(payload.user.email ?? email);
        return;
      }
      setUser(payload.user);
      navigate("/", { replace: true });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось зарегистрироваться");
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    if (!pendingEmail) return;
    try {
      await api.resendVerification(pendingEmail);
      setResent(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось отправить письмо");
    }
  };

  if (pendingEmail) {
    return (
      <AuthShell
        title="Проверьте почту"
        subtitle="Аккаунт создан. Остался один шаг."
        footer={
          <p>
            Уже подтвердили? <Link to="/login">Войти</Link>
          </p>
        }
      >
        <div className="auth-note">
          <MailCheck size={28} aria-hidden="true" />
          <p>
            Мы отправили письмо на <strong>{pendingEmail}</strong>. Перейдите по ссылке
            из письма, чтобы активировать аккаунт.
          </p>
        </div>
        {resent ? (
          <p className="form-success" role="status">
            Письмо отправлено ещё раз.
          </p>
        ) : (
          <button type="button" className="button ghost wide" onClick={() => void resend()}>
            Отправить письмо повторно
          </button>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Создать аккаунт"
      subtitle="Регистрация открыта для всех."
      footer={
        <p>
          Уже есть аккаунт? <Link to="/login">Войти</Link>
        </p>
      }
    >
      <form className="auth-form" onSubmit={submit}>
        <label className="field">
          <span>Имя пользователя</span>
          <input
            className="input"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            autoComplete="username"
            required
            maxLength={64}
            autoFocus
          />
        </label>

        <label className="field">
          <span>Email</span>
          <input
            className="input"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="email"
            required
            maxLength={254}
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
              autoComplete="new-password"
              required
              minLength={10}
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
          {busy ? <Loader2 size={17} className="spin" /> : <UserPlus size={17} />}
          Зарегистрироваться
        </button>
      </form>
    </AuthShell>
  );
}
