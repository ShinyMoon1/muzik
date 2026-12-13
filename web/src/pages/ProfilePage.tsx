import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import {
  BadgeCheck,
  KeyRound,
  Loader2,
  LogOut,
  Mail,
  Moon,
  Palette,
  ShieldCheck,
  Sun,
  UserRound,
} from "lucide-react";

import { api } from "../api/client";
import type { ThemeMode } from "../api/types";
import { Avatar } from "../components/Avatar";
import { PageHeader } from "../components/PageHeader";
import { useAuth } from "../features/auth/AuthProvider";
import { useTheme } from "../features/theme/ThemeProvider";
import { useToast } from "../features/toast/ToastProvider";

export default function ProfilePage() {
  const { user, setUser, logout } = useAuth();
  const { theme, setTheme } = useTheme();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [displayName, setDisplayName] = useState(user?.display_name ?? "");
  const [savingName, setSavingName] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);

  const [emailPassword, setEmailPassword] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [savingEmail, setSavingEmail] = useState(false);

  if (!user) return null;

  const name = user.display_name || user.username;

  const saveName = async (event: FormEvent) => {
    event.preventDefault();
    if (savingName) return;
    setSavingName(true);
    try {
      const payload = await api.updateProfile({
        display_name: displayName.trim(),
      });
      setUser(payload.user);
      setDisplayName(payload.user.display_name);
      toast("Имя профиля сохранено", "success");
    } catch (cause) {
      toast(cause instanceof Error ? cause.message : "Не удалось сохранить имя", "error");
    } finally {
      setSavingName(false);
    }
  };

  const savePassword = async (event: FormEvent) => {
    event.preventDefault();
    if (savingPassword) return;
    if (newPassword !== confirmPassword) {
      toast("Новые пароли не совпадают", "error");
      return;
    }
    setSavingPassword(true);
    try {
      await api.changePassword(currentPassword, newPassword);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      toast("Пароль обновлён. Другие сессии завершены", "success");
    } catch (cause) {
      toast(cause instanceof Error ? cause.message : "Не удалось сменить пароль", "error");
    } finally {
      setSavingPassword(false);
    }
  };

  const saveEmail = async (event: FormEvent) => {
    event.preventDefault();
    if (savingEmail) return;
    setSavingEmail(true);
    try {
      const payload = await api.changeEmail(emailPassword, newEmail);
      setEmailPassword("");
      setNewEmail("");
      const refreshed = await api.me();
      setUser(refreshed.user);
      toast(
        payload.verification_required
          ? `Подтвердите новый адрес: письмо отправлено на ${payload.email}`
          : "Email обновлён",
        "success",
      );
    } catch (cause) {
      toast(cause instanceof Error ? cause.message : "Не удалось изменить email", "error");
    } finally {
      setSavingEmail(false);
    }
  };

  const signOutEverywhere = async () => {
    try {
      await api.logoutAll();
    } catch {
      // The session may already be invalid; the local logout still applies.
    }
    try {
      await logout();
    } catch {
      // Ignore: cookies are cleared locally either way.
    }
    navigate("/login", { replace: true });
  };

  const themeOptions: { value: ThemeMode; label: string; icon: typeof Sun }[] = [
    { value: "dark", label: "Тёмная", icon: Moon },
    { value: "light", label: "Светлая", icon: Sun },
  ];

  return (
    <div className="page profile-page">
      <PageHeader
        eyebrow="Аккаунт"
        title="Профиль"
        subtitle="Настройки видны только вам. Смена имени и темы применяется сразу."
      />

      <section className="profile-hero panel">
        <Avatar name={name} size="lg" />
        <div className="profile-identity">
          <h2>{name}</h2>
          <p className="muted">@{user.username}</p>
          <div className="badge-row">
            <span className="badge">
              {user.role === "admin" ? (
                <>
                  <ShieldCheck size={14} /> Администратор
                </>
              ) : (
                <>
                  <UserRound size={14} /> Слушатель
                </>
              )}
            </span>
            <span className={`badge ${user.email_verified ? "badge-success" : "badge-warning"}`}>
              <BadgeCheck size={14} />
              {user.email_verified ? "Email подтверждён" : "Email не подтверждён"}
            </span>
          </div>
        </div>
        <div className="profile-contact">
          <span className="muted small">Текущий email</span>
          <strong>{user.email ?? "не указан"}</strong>
          {user.pending_email && (
            <span className="muted small">
              Ожидает подтверждения: {user.pending_email}
            </span>
          )}
        </div>
      </section>

      <div className="settings-grid">
        <section className="panel settings-card">
          <header className="settings-head">
            <UserRound size={19} aria-hidden="true" />
            <div>
              <h2>Отображаемое имя</h2>
              <p className="muted small">Как вас видят авторы плейлистов.</p>
            </div>
          </header>
          <form className="auth-form" onSubmit={saveName}>
            <label className="field">
              <span>Имя</span>
              <input
                className="input"
                value={displayName}
                onChange={(event) => setDisplayName(event.target.value)}
                maxLength={80}
                placeholder={user.username}
              />
            </label>
            <button
              type="submit"
              className="button primary"
              disabled={savingName || displayName.trim() === user.display_name}
            >
              {savingName && <Loader2 size={16} className="spin" />}
              Сохранить
            </button>
          </form>
        </section>

        <section className="panel settings-card">
          <header className="settings-head">
            <Palette size={19} aria-hidden="true" />
            <div>
              <h2>Оформление</h2>
              <p className="muted small">Тема сохраняется в аккаунте и на устройстве.</p>
            </div>
          </header>
          <div className="theme-choice" role="radiogroup" aria-label="Тема интерфейса">
            {themeOptions.map((option) => (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={theme === option.value}
                className={`theme-option ${theme === option.value ? "is-active" : ""}`}
                onClick={() => setTheme(option.value)}
              >
                <option.icon size={20} aria-hidden="true" />
                <span>{option.label}</span>
              </button>
            ))}
          </div>
        </section>

        <section className="panel settings-card">
          <header className="settings-head">
            <KeyRound size={19} aria-hidden="true" />
            <div>
              <h2>Смена пароля</h2>
              <p className="muted small">Остальные сессии будут завершены.</p>
            </div>
          </header>
          <form className="auth-form" onSubmit={savePassword}>
            <label className="field">
              <span>Текущий пароль</span>
              <input
                className="input"
                type="password"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(event) => setCurrentPassword(event.target.value)}
                required
                maxLength={256}
              />
            </label>
            <label className="field">
              <span>Новый пароль</span>
              <input
                className="input"
                type="password"
                autoComplete="new-password"
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                required
                minLength={10}
                maxLength={256}
              />
              <span className="field-hint">Минимум 10 символов.</span>
            </label>
            <label className="field">
              <span>Повторите новый пароль</span>
              <input
                className="input"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                required
                minLength={10}
                maxLength={256}
              />
            </label>
            <button type="submit" className="button primary" disabled={savingPassword}>
              {savingPassword && <Loader2 size={16} className="spin" />}
              Сменить пароль
            </button>
          </form>
        </section>

        <section className="panel settings-card">
          <header className="settings-head">
            <Mail size={19} aria-hidden="true" />
            <div>
              <h2>Смена email</h2>
              <p className="muted small">
                Новый адрес нужно будет подтвердить письмом.
              </p>
            </div>
          </header>
          <form className="auth-form" onSubmit={saveEmail}>
            <label className="field">
              <span>Новый email</span>
              <input
                className="input"
                type="email"
                autoComplete="email"
                value={newEmail}
                onChange={(event) => setNewEmail(event.target.value)}
                required
                maxLength={254}
              />
            </label>
            <label className="field">
              <span>Текущий пароль</span>
              <input
                className="input"
                type="password"
                autoComplete="current-password"
                value={emailPassword}
                onChange={(event) => setEmailPassword(event.target.value)}
                required
                maxLength={256}
              />
            </label>
            <button type="submit" className="button primary" disabled={savingEmail}>
              {savingEmail && <Loader2 size={16} className="spin" />}
              Изменить email
            </button>
          </form>
        </section>
      </div>

      <section className="panel settings-card danger-zone">
        <header className="settings-head">
          <LogOut size={19} aria-hidden="true" />
          <div>
            <h2>Сессии</h2>
            <p className="muted small">
              Завершите вход на всех устройствах, включая это.
            </p>
          </div>
        </header>
        <button type="button" className="button danger" onClick={() => void signOutEverywhere()}>
          <LogOut size={16} /> Выйти на всех устройствах
        </button>
      </section>
    </div>
  );
}
