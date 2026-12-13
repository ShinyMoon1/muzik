import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  Activity,
  BadgeCheck,
  Ban,
  HardDrive,
  ListMusic,
  Loader2,
  Music2,
  RefreshCw,
  Search,
  ShieldCheck,
  UserCheck,
  Users,
  UserX,
} from "lucide-react";

import { api } from "../api/client";
import type { AdminStats, AdminUser, UserRole } from "../api/types";
import { Avatar } from "../components/Avatar";
import { EmptyState } from "../components/EmptyState";
import { PageHeader } from "../components/PageHeader";
import { useAuth } from "../features/auth/AuthProvider";
import { useToast } from "../features/toast/ToastProvider";
import { formatBytes, formatDate, pluralRu } from "../utils/format";

const PAGE_SIZE = 100;

export default function AdminPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [total, setTotal] = useState(0);
  const [query, setQuery] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [list, summary] = await Promise.all([
        api.adminUsers(appliedQuery, PAGE_SIZE, 0),
        api.adminStats(),
      ]);
      setUsers(list.users);
      setTotal(list.total);
      setStats(summary);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось загрузить админ-панель");
    } finally {
      setLoading(false);
    }
  }, [appliedQuery]);

  useEffect(() => {
    void load();
  }, [load, version]);

  const loadMore = async () => {
    if (loading || loadingMore) return;
    setLoadingMore(true);
    try {
      const payload = await api.adminUsers(appliedQuery, PAGE_SIZE, users.length);
      setUsers((current) => {
        const known = new Set(current.map((item) => item.id));
        return [...current, ...payload.users.filter((item) => !known.has(item.id))];
      });
      setTotal(payload.total);
    } catch (cause) {
      toast(cause instanceof Error ? cause.message : "Не удалось загрузить ещё", "error");
    } finally {
      setLoadingMore(false);
    }
  };

  const search = (event: FormEvent) => {
    event.preventDefault();
    setAppliedQuery(query.trim());
  };

  const patch = async (
    target: AdminUser,
    changes: { role?: UserRole; blocked?: boolean; email_verified?: boolean },
    message: string,
  ) => {
    setPendingId(target.id);
    try {
      const updated = await api.adminUpdateUser(target.id, changes);
      setUsers((current) =>
        current.map((item) => (item.id === updated.id ? updated : item)),
      );
      toast(message, "success");
      // Role/block changes shift the counters.
      api
        .adminStats()
        .then(setStats)
        .catch(() => {
          // The table stays usable; counters refresh on the next load.
        });
    } catch (cause) {
      toast(cause instanceof Error ? cause.message : "Не удалось обновить пользователя", "error");
    } finally {
      setPendingId(null);
    }
  };

  return (
    <div className="page admin-page">
      <PageHeader
        eyebrow="Управление"
        title="Админ-панель"
        subtitle="Пользователи, роли, блокировки и состояние общей библиотеки."
        actions={
          <button
            type="button"
            className="button ghost"
            onClick={() => setVersion((current) => current + 1)}
            disabled={loading}
          >
            <RefreshCw size={16} /> Обновить
          </button>
        }
      />

      {stats && (
        <div className="stat-grid">
          <StatCard icon={<Users size={20} />} label="Пользователи" value={stats.users} />
          <StatCard icon={<ShieldCheck size={20} />} label="Администраторы" value={stats.admins} />
          <StatCard icon={<UserX size={20} />} label="Заблокированы" value={stats.blocked} />
          <StatCard icon={<Music2 size={20} />} label="Треки" value={stats.tracks} />
          <StatCard icon={<ListMusic size={20} />} label="Плейлисты" value={stats.playlists} />
          <StatCard
            icon={<Activity size={20} />}
            label="Прослушиваний за 24 ч"
            value={stats.plays_today}
          />
          <StatCard
            icon={<HardDrive size={20} />}
            label="Занято на диске"
            value={formatBytes(stats.total_bytes)}
          />
        </div>
      )}

      <form className="admin-search panel" onSubmit={search} role="search">
        <span className="search-form-input">
          <Search size={18} aria-hidden="true" />
          <input
            className="input"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Логин или email…"
            aria-label="Поиск пользователей"
            maxLength={200}
          />
        </span>
        <button type="submit" className="button primary">
          Искать
        </button>
        {appliedQuery && (
          <button
            type="button"
            className="button ghost"
            onClick={() => {
              setQuery("");
              setAppliedQuery("");
            }}
          >
            Сбросить
          </button>
        )}
      </form>

      {error ? (
        <div className="panel error-panel" role="alert">
          <p>{error}</p>
          <button type="button" className="button ghost" onClick={() => void load()}>
            <RefreshCw size={16} /> Повторить
          </button>
        </div>
      ) : loading ? (
        <p className="center-row muted">
          <Loader2 size={20} className="spin" /> Загрузка пользователей…
        </p>
      ) : users.length === 0 ? (
        <EmptyState
          icon={<Users size={32} />}
          title="Никого не нашли"
          text="Измените поисковый запрос или сбросьте фильтр."
        />
      ) : (
        <>
          <div className="admin-table panel" role="table" aria-label="Пользователи">
            <div className="admin-row admin-head" role="row">
              <span role="columnheader">Пользователь</span>
              <span role="columnheader">Роль</span>
              <span role="columnheader">Статус</span>
              <span role="columnheader">Активность</span>
              <span role="columnheader">Действия</span>
            </div>

            {users.map((item) => {
              const isSelf = item.id === user?.id;
              const pending = pendingId === item.id;
              return (
                <div
                  key={item.id}
                  className={`admin-row ${item.blocked ? "is-blocked" : ""}`}
                  role="row"
                >
                  <span className="admin-user" role="cell">
                    <Avatar name={item.display_name || item.username} size="sm" />
                    <span className="admin-user-info">
                      <span className="admin-user-name">
                        {item.display_name || item.username}
                        {isSelf && <span className="admin-you">вы</span>}
                      </span>
                      <span className="muted small">
                        @{item.username}
                        {item.email ? ` · ${item.email}` : ""}
                      </span>
                      <span className="muted small">
                        С нами с {formatDate(item.created_at)}
                      </span>
                    </span>
                  </span>

                  <span role="cell">
                    <select
                      className="input select admin-role"
                      value={item.role}
                      disabled={pending || isSelf}
                      aria-label={`Роль ${item.username}`}
                      onChange={(event) =>
                        void patch(
                          item,
                          { role: event.target.value as UserRole },
                          event.target.value === "admin"
                            ? `«${item.username}» теперь администратор`
                            : `«${item.username}» теперь слушатель`,
                        )
                      }
                    >
                      <option value="user">Слушатель</option>
                      <option value="admin">Администратор</option>
                    </select>
                  </span>

                  <span className="admin-status" role="cell">
                    <span className={`badge ${item.blocked ? "badge-danger" : "badge-success"}`}>
                      {item.blocked ? (
                        <>
                          <Ban size={13} /> Заблокирован
                        </>
                      ) : (
                        <>
                          <UserCheck size={13} /> Активен
                        </>
                      )}
                    </span>
                    <span
                      className={`badge ${item.email_verified ? "badge-success" : "badge-warning"}`}
                    >
                      <BadgeCheck size={13} />
                      {item.email_verified ? "Подтверждён" : "Не подтверждён"}
                    </span>
                  </span>

                  <span className="admin-activity muted small" role="cell">
                    <span>
                      {item.tracks_uploaded}{" "}
                      {pluralRu(item.tracks_uploaded, ["трек", "трека", "треков"])}
                    </span>
                    <span>
                      {item.playlists}{" "}
                      {pluralRu(item.playlists, ["плейлист", "плейлиста", "плейлистов"])}
                    </span>
                  </span>

                  <span className="admin-actions" role="cell">
                    {pending ? (
                      <Loader2 size={17} className="spin" aria-label="Сохранение" />
                    ) : (
                      <>
                        <button
                          type="button"
                          className="button ghost small"
                          onClick={() =>
                            void patch(
                              item,
                              { email_verified: !item.email_verified },
                              item.email_verified
                                ? `Email «${item.username}» больше не подтверждён`
                                : `Email «${item.username}» подтверждён`,
                            )
                          }
                        >
                          {item.email_verified ? "Снять подтверждение" : "Подтвердить"}
                        </button>
                        <button
                          type="button"
                          className={`button small ${item.blocked ? "ghost" : "danger"}`}
                          disabled={isSelf}
                          title={isSelf ? "Нельзя заблокировать себя" : undefined}
                          onClick={() =>
                            void patch(
                              item,
                              { blocked: !item.blocked },
                              item.blocked
                                ? `«${item.username}» разблокирован`
                                : `«${item.username}» заблокирован`,
                            )
                          }
                        >
                          {item.blocked ? <UserCheck size={15} /> : <Ban size={15} />}
                          {item.blocked ? "Разблокировать" : "Заблокировать"}
                        </button>
                      </>
                    )}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="list-footer">
            <span className="muted small" aria-live="polite">
              Показано {users.length} из {total}
            </span>
            {users.length < total && (
              <button
                type="button"
                className="button ghost"
                onClick={() => void loadMore()}
                disabled={loadingMore}
              >
                {loadingMore && <Loader2 size={16} className="spin" />}
                {loadingMore ? "Загружаем…" : "Показать ещё"}
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function StatCard({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: number | string;
}) {
  return (
    <div className="stat-card panel">
      <span className="stat-icon" aria-hidden="true">
        {icon}
      </span>
      <span className="stat-value">{value}</span>
      <span className="stat-label muted small">{label}</span>
    </div>
  );
}
