import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { CheckCircle2, Loader2, MailCheck, XCircle } from "lucide-react";

import { api } from "../api/client";
import { AuthShell } from "../components/AuthShell";
import { useAuth } from "../features/auth/AuthProvider";

type State = "idle" | "loading" | "success" | "error";

export default function VerifyEmailPage() {
  const { setUser } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const [state, setState] = useState<State>(token ? "loading" : "idle");
  const [error, setError] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [resent, setResent] = useState(false);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    api
      .verifyEmail(token)
      .then((payload) => {
        if (cancelled) return;
        setUser(payload.user);
        setState("success");
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        setError(cause instanceof Error ? cause.message : "Ссылка недействительна");
        setState("error");
      });
    return () => {
      cancelled = true;
    };
  }, [token, setUser]);

  const resend = async (event: FormEvent) => {
    event.preventDefault();
    try {
      await api.resendVerification(email);
      setResent(true);
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось отправить письмо");
    }
  };

  return (
    <AuthShell
      title="Подтверждение email"
      subtitle="Активируем аккаунт по ссылке из письма."
      footer={
        <p>
          <Link to="/login">Вернуться ко входу</Link>
        </p>
      }
    >
      {state === "loading" && (
        <p className="center-row muted">
          <Loader2 size={20} className="spin" /> Проверяем ссылку…
        </p>
      )}

      {state === "success" && (
        <>
          <div className="auth-note success">
            <CheckCircle2 size={30} aria-hidden="true" />
            <p>Email подтверждён. Можно пользоваться библиотекой.</p>
          </div>
          <button
            type="button"
            className="button primary wide"
            onClick={() => navigate("/", { replace: true })}
          >
            Перейти в библиотеку
          </button>
        </>
      )}

      {state === "error" && (
        <div className="auth-note danger">
          <XCircle size={28} aria-hidden="true" />
          <p>{error}</p>
        </div>
      )}

      {(state === "idle" || state === "error") && (
        <form className="auth-form" onSubmit={resend}>
          <div className="auth-note">
            <MailCheck size={26} aria-hidden="true" />
            <p>Укажите email, на который зарегистрирован аккаунт, и мы отправим письмо ещё раз.</p>
          </div>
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
            />
          </label>
          {resent && (
            <p className="form-success" role="status">
              Письмо отправлено. Проверьте почту.
            </p>
          )}
          {error && state === "idle" && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <button type="submit" className="button primary wide" disabled={!email.trim()}>
            Отправить письмо
          </button>
        </form>
      )}
    </AuthShell>
  );
}
