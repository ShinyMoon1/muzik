import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Loader2, MailCheck, Send } from "lucide-react";

import { api } from "../api/client";
import { AuthShell } from "../components/AuthShell";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await api.forgotPassword(email);
      setSent(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось отправить письмо");
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell
      title="Восстановление пароля"
      subtitle="Пришлём ссылку для смены пароля."
      footer={
        <p>
          Вспомнили пароль? <Link to="/login">Войти</Link>
        </p>
      }
    >
      {sent ? (
        <div className="auth-note success">
          <MailCheck size={28} aria-hidden="true" />
          <p>
            Если аккаунт с адресом <strong>{email}</strong> существует, письмо со ссылкой
            уже отправлено. Ссылка действует один час.
          </p>
        </div>
      ) : (
        <form className="auth-form" onSubmit={submit}>
          <label className="field">
            <span>Email</span>
            <input
              className="input"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
              maxLength={254}
              autoComplete="email"
              autoFocus
            />
          </label>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <button type="submit" className="button primary wide" disabled={busy}>
            {busy ? <Loader2 size={17} className="spin" /> : <Send size={17} />}
            Отправить ссылку
          </button>
        </form>
      )}
    </AuthShell>
  );
}
