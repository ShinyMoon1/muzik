import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { Loader2, RefreshCw, Search, SlidersHorizontal, X } from "lucide-react";

import { api } from "../api/client";
import type { Facets, TrackList as TrackListResponse } from "../api/types";
import { EmptyState } from "../components/EmptyState";
import { PageHeader } from "../components/PageHeader";
import { TrackList } from "../features/library/TrackList";
import { useLibrarySignal } from "../features/library/useLibrarySignal";
import { pluralRu } from "../utils/format";

const DURATION_OPTIONS = [
  { value: "", label: "Любая длительность" },
  { value: "short", label: "До 3 минут" },
  { value: "medium", label: "3–6 минут" },
  { value: "long", label: "Больше 6 минут" },
];

const SORTS = [
  { value: "newest", label: "Сначала новые" },
  { value: "title", label: "По названию" },
  { value: "artist", label: "По исполнителю" },
  { value: "duration", label: "По длительности" },
  { value: "year", label: "По году" },
];

function durationRange(value: string): { min?: number; max?: number } {
  if (value === "short") return { max: 180 };
  if (value === "medium") return { min: 180, max: 360 };
  if (value === "long") return { min: 360 };
  return {};
}

export default function SearchPage() {
  const [params, setParams] = useSearchParams();
  const urlQuery = params.get("q") ?? "";
  const [input, setInput] = useState(urlQuery);
  const [genre, setGenre] = useState(params.get("genre") ?? "");
  const [yearFrom, setYearFrom] = useState(params.get("year_from") ?? "");
  const [yearTo, setYearTo] = useState(params.get("year_to") ?? "");
  const [duration, setDuration] = useState(params.get("duration") ?? "");
  const [sort, setSort] = useState(params.get("sort") ?? "newest");
  const [facets, setFacets] = useState<Facets | null>(null);
  const [result, setResult] = useState<TrackListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const signal = useLibrarySignal();

  useEffect(() => {
    setInput(urlQuery);
  }, [urlQuery]);

  useEffect(() => {
    api
      .facets()
      .then(setFacets)
      .catch(() => {
        // Filters still work with free-form values.
      });
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const range = durationRange(duration);
    try {
      const payload = await api.tracks({
        q: urlQuery,
        genre,
        year_from: yearFrom ? Number(yearFrom) : undefined,
        year_to: yearTo ? Number(yearTo) : undefined,
        min_duration: range.min,
        max_duration: range.max,
        sort,
        limit: 100,
      });
      setResult(payload);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Поиск не удался");
    } finally {
      setLoading(false);
    }
  }, [urlQuery, genre, yearFrom, yearTo, duration, sort]);

  useEffect(() => {
    void load();
  }, [load, signal]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const next = new URLSearchParams(params);
    const trimmed = input.trim();
    if (trimmed) next.set("q", trimmed);
    else next.delete("q");
    setParams(next, { replace: true });
  };

  const reset = () => {
    setGenre("");
    setYearFrom("");
    setYearTo("");
    setDuration("");
    setSort("newest");
    setInput("");
    setParams({}, { replace: true });
  };

  const hasFilters = Boolean(genre || yearFrom || yearTo || duration || sort !== "newest");

  return (
    <div className="page">
      <PageHeader
        eyebrow="Поиск"
        title="Найдите свой трек"
        subtitle="Ищите по названию, исполнителю и альбому, уточняйте жанр, год и длительность."
      />

      <form className="search-form panel" onSubmit={submit} role="search">
        <div className="search-form-row">
          <span className="search-form-input">
            <Search size={19} aria-hidden="true" />
            <input
              className="input"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="Название, исполнитель, альбом…"
              aria-label="Поисковый запрос"
              maxLength={200}
            />
          </span>
          <button type="submit" className="button primary">
            Искать
          </button>
        </div>

        <div className="filter-bar">
          <span className="filter-label">
            <SlidersHorizontal size={15} aria-hidden="true" /> Фильтры
          </span>
          <label className="filter-field">
            <span>Жанр</span>
            <select
              className="input select"
              value={genre}
              onChange={(event) => setGenre(event.target.value)}
            >
              <option value="">Любой</option>
              {(facets?.genres ?? []).map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>
          <label className="filter-field">
            <span>Год от</span>
            <input
              className="input"
              type="number"
              min={1900}
              max={2100}
              value={yearFrom}
              onChange={(event) => setYearFrom(event.target.value)}
              placeholder={facets?.min_year ? String(facets.min_year) : "1900"}
            />
          </label>
          <label className="filter-field">
            <span>Год до</span>
            <input
              className="input"
              type="number"
              min={1900}
              max={2100}
              value={yearTo}
              onChange={(event) => setYearTo(event.target.value)}
              placeholder={facets?.max_year ? String(facets.max_year) : "2100"}
            />
          </label>
          <label className="filter-field">
            <span>Длительность</span>
            <select
              className="input select"
              value={duration}
              onChange={(event) => setDuration(event.target.value)}
            >
              {DURATION_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label className="filter-field">
            <span>Сортировка</span>
            <select
              className="input select"
              value={sort}
              onChange={(event) => setSort(event.target.value)}
            >
              {SORTS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          {hasFilters && (
            <button type="button" className="button ghost small filter-reset" onClick={reset}>
              <X size={14} /> Сбросить
            </button>
          )}
        </div>

        {facets && facets.genres.length > 0 && (
          <div className="chip-row" aria-label="Быстрый выбор жанра">
            <button
              type="button"
              className={`chip ${genre === "" ? "is-active" : ""}`}
              onClick={() => setGenre("")}
            >
              Все жанры
            </button>
            {facets.genres.slice(0, 14).map((item) => (
              <button
                key={item}
                type="button"
                className={`chip ${genre === item ? "is-active" : ""}`}
                onClick={() => setGenre(genre === item ? "" : item)}
              >
                {item}
              </button>
            ))}
          </div>
        )}
      </form>

      <section className="section">
        <div className="section-head">
          <div>
            <p className="eyebrow">{result ? `${result.total} результатов` : "Результаты"}</p>
            <h2>
              {urlQuery ? `По запросу «${urlQuery}»` : "Все треки"}
            </h2>
          </div>
          {result && (
            <span className="muted small">
              {result.total}{" "}
              {pluralRu(result.total, ["трек", "трека", "треков"])}
            </span>
          )}
        </div>

        {error ? (
          <div className="panel error-panel" role="alert">
            <p>{error}</p>
            <button type="button" className="button ghost" onClick={() => void load()}>
              <RefreshCw size={16} /> Повторить
            </button>
          </div>
        ) : loading ? (
          <p className="center-row muted">
            <Loader2 size={20} className="spin" /> Ищем…
          </p>
        ) : result && result.tracks.length > 0 ? (
          <TrackList tracks={result.tracks} />
        ) : (
          <EmptyState
            icon={<Search size={30} />}
            title="Ничего не нашлось"
            text="Попробуйте изменить запрос или сбросить фильтры."
            action={
              <button type="button" className="button ghost" onClick={reset}>
                Сбросить фильтры
              </button>
            }
          />
        )}
      </section>
    </div>
  );
}
