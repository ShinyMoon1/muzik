import { Component, type ErrorInfo, type ReactNode } from "react";

type ErrorBoundaryProps = {
  children: ReactNode;
};

type ErrorBoundaryState = {
  error: Error | null;
};

/**
 * Last-resort recovery for render/effect crashes.
 *
 * Without this, any uncaught error unmounts the whole tree and leaves a blank
 * page that only a manual localStorage clear could fix.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("muzik render error", error, info.componentStack);
  }

  private reload = (): void => {
    window.location.reload();
  };

  private resetLocalData = (): void => {
    try {
      window.localStorage.removeItem("muzik-player");
    } catch {
      // Storage may be unavailable (private mode); reloading is still useful.
    }
    window.location.reload();
  };

  render(): ReactNode {
    if (!this.state.error) {
      return this.props.children;
    }
    return (
      <div className="crash-screen" role="alert">
        <h1>Что-то пошло не так</h1>
        <p className="muted">
          Интерфейс столкнулся с ошибкой. Библиотека и аккаунт не затронуты.
        </p>
        <p className="muted small crash-detail">{this.state.error.message}</p>
        <div className="crash-actions">
          <button type="button" className="button primary" onClick={this.reload}>
            Перезагрузить
          </button>
          <button type="button" className="button ghost" onClick={this.resetLocalData}>
            Сбросить локальные данные
          </button>
        </div>
      </div>
    );
  }
}
