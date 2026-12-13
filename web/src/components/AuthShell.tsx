import type { ReactNode } from "react";
import { Link } from "react-router-dom";

type AuthShellProps = {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer?: ReactNode;
};

export function AuthShell({ title, subtitle, children, footer }: AuthShellProps) {
  return (
    <div className="auth-page">
      <aside className="auth-art" aria-hidden="true">
        <div className="auth-art-inner">
          <Link to="/login" className="auth-brand">
            <span className="brand-mark">
              <span />
              <span />
              <span />
              <span />
            </span>
            muzik
          </Link>
          <div className="auth-art-copy">
            <p className="eyebrow">Общая музыкальная библиотека</p>
            <h2>Всё, что вы слушаете, — в одном месте.</h2>
            <p>
              Загружайте треки, собирайте плейлисты и находите новое в рекомендациях.
            </p>
          </div>
          <div className="auth-equalizer" aria-hidden="true">
            {Array.from({ length: 18 }, (_, index) => (
              <span key={index} style={{ animationDelay: `${index * 0.09}s` }} />
            ))}
          </div>
        </div>
      </aside>

      <main className="auth-panel">
        <div className="auth-card">
          <Link to="/login" className="auth-brand auth-brand-mobile">
            <span className="brand-mark">
              <span />
              <span />
              <span />
              <span />
            </span>
            muzik
          </Link>
          <header>
            <h1>{title}</h1>
            <p className="page-sub">{subtitle}</p>
          </header>
          {children}
          {footer && <div className="auth-footer">{footer}</div>}
        </div>
      </main>
    </div>
  );
}
