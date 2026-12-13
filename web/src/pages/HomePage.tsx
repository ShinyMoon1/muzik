import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  ListMusic,
  Loader2,
  Play,
  RefreshCw,
  Sparkles,
  Upload,
  Users,
} from "lucide-react";

import { api } from "../api/client";
import type { Playlist, Stats, Track } from "../api/types";
import { EmptyState } from "../components/EmptyState";
import { PlaylistCard } from "../components/PlaylistCard";
import { TrackCard } from "../components/TrackCard";
import { useAuth } from "../features/auth/AuthProvider";
import { useLibrarySignal } from "../features/library/useLibrarySignal";
import { usePlayerStore } from "../features/player/playerStore";
import { useToast } from "../features/toast/ToastProvider";
import { useUiStore } from "../features/ui/uiStore";
import { pluralRu } from "../utils/format";

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 5) return "Доброй ночи";
  if (hour < 12) return "Доброе утро";
  if (hour < 18) return "Добрый день";
  return "Добрый вечер";
}

export default function HomePage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const openUpload = useUiStore((state) => state.openUpload);
  const signal = useLibrarySignal();
  const [newest, setNewest] = useState<Track[]>([]);
  const [recommended, setRecommended] = useState<Track[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [latest, recommendations, publicLists, summary] = await Promise.all([
        api.tracks({ sort: "newest", limit: 8 }),
        api.recommendations(8),
        api.playlists("public"),
        api.stats(),
      ]);
      setNewest(latest.tracks);
      setRecommended(recommendations.tracks);
      setPlaylists(publicLists.playlists.slice(0, 6));
      setStats(summary);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось загрузить главную");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, signal]);

  const play = (tracks: Track[], index: number) => {
    if (tracks.length === 0) return;
    usePlayerStore.getState().playQueue(tracks, index);
  };

  const displayName = user?.display_name || user?.username || "";
  const recommendedUnique = recommended.filter(
    (track) => !newest.some((item) => item.id === track.id),
  );

  return (
    <div className="page home-page">
      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow">{greeting()}</p>
          <h1>{displayName}</h1>
          <p className="hero-sub">
            Общая библиотека{muzikStats(stats)}. Слушайте новое, собирайте плейлисты и
            возвращайтесь к любимым трекам.
          </p>
          <div className="hero-actions">
            <button
              type="button"
              className="button primary"
              onClick={() => play(newest, 0)}
              disabled={newest.length === 0}
            >
              <Play size={17} fill="currentColor" />
              Слушать новинки
            </button>
            <button type="button" className="button ghost" onClick={openUpload}>
              <Upload size={17} />
              Загрузить трек
            </button>
          </div>
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="hero-disc">
            <span />
            <span />
            <span />
            <span />
            <span />
          </div>
        </div>
      </section>

      {loading ? (
        <div className="home-loading" role="status" aria-label="Загрузка">
          <Loader2 size={26} className="spin" />
        </div>
      ) : error ? (
        <div className="panel error-panel" role="alert">
          <p>{error}</p>
          <button type="button" className="button ghost" onClick={() => void load()}>
            <RefreshCw size={16} /> Повторить
          </button>
        </div>
      ) : (
        <>
          {recommendedUnique.length > 0 && (
            <section className="section">
              <div className="section-head">
                <div>
                  <p className="eyebrow">Подобрано для вас</p>
                  <h2>
                    <Sparkles size={20} aria-hidden="true" /> Рекомендации
                  </h2>
                </div>
                <Link to="/search" className="text-link">
                  Искать ещё <ArrowRight size={15} />
                </Link>
              </div>
              <div className="card-grid">
                {recommendedUnique.map((track, index) => (
                  <TrackCard
                    key={track.id}
                    track={track}
                    onPlay={() => play(recommendedUnique, index)}
                  />
                ))}
              </div>
            </section>
          )}

          <section className="section">
            <div className="section-head">
              <div>
                <p className="eyebrow">Общая библиотека</p>
                <h2>Недавно добавлены</h2>
              </div>
              <Link to="/library" className="text-link">
                Вся библиотека <ArrowRight size={15} />
              </Link>
            </div>
            {newest.length === 0 ? (
              <EmptyState
                icon={<MusicIcon />}
                title="Библиотека пока пуста"
                text="Загрузите первый MP3 — теги, обложка и длительность определятся автоматически."
                action={
                  <button type="button" className="button primary" onClick={openUpload}>
                    <Upload size={16} /> Загрузить трек
                  </button>
                }
              />
            ) : (
              <div className="card-grid">
                {newest.map((track, index) => (
                  <TrackCard
                    key={track.id}
                    track={track}
                    onPlay={() => play(newest, index)}
                  />
                ))}
              </div>
            )}
          </section>

          {playlists.length > 0 && (
            <section className="section">
              <div className="section-head">
                <div>
                  <p className="eyebrow">Открыты для всех</p>
                  <h2>
                    <ListMusic size={20} aria-hidden="true" /> Публичные плейлисты
                  </h2>
                </div>
                <Link to="/playlists" className="text-link">
                  Все плейлисты <ArrowRight size={15} />
                </Link>
              </div>
              <div className="card-grid">
                {playlists.map((playlist) => (
                  <PlaylistCard key={playlist.id} playlist={playlist} />
                ))}
              </div>
            </section>
          )}

          {stats && stats.users > 0 && (
            <section className="community-banner">
              <Users size={20} aria-hidden="true" />
              <span>
                {stats.users} {pluralRu(stats.users, ["слушатель", "слушателя", "слушателей"])}{" "}
                уже делятся музыкой
              </span>
              <button
                type="button"
                className="text-link"
                onClick={() => {
                  void navigator.clipboard?.writeText(window.location.origin).then(
                    () => toast("Ссылка на muzik скопирована", "success"),
                    () => toast("Не удалось скопировать ссылку", "error"),
                  );
                }}
              >
                Пригласить
              </button>
            </section>
          )}
        </>
      )}
    </div>
  );
}

function muzikStats(stats: Stats | null): string {
  if (!stats) return "";
  const tracks = `${stats.tracks} ${pluralRu(stats.tracks, ["трек", "трека", "треков"])}`;
  const users = `${stats.users} ${pluralRu(stats.users, ["слушатель", "слушателя", "слушателей"])}`;
  return ` · ${tracks} · ${users}`;
}

function MusicIcon() {
  return <ListMusic size={30} />;
}
