# muzik

Личный музыкальный сервер и плеер в тёмном стиле Spotify / Яндекс Музыки. Один
администратор, своя MP3-библиотека, без внешних каталогов и рекомендаций.

## Возможности

- Вход по паролю, одна учётная запись администратора, серверные сессии в Postgres.
- Загрузка MP3 перетаскиванием или выбором файлов, прогресс и очередь загрузок.
- Автоматическое чтение ID3-тегов (название, исполнитель, альбом), длительности и
  встроенной обложки через `mutagen`. Если тегов нет — разбор имени файла
  `Исполнитель - Название.mp3`.
- Защита от дублей по SHA-256.
- Библиотека с поиском без учёта регистра (включая кириллицу), сортировкой и
  подгрузкой страницами.
- Плеер: очередь, перемешивание, повтор, громкость, перемотка, нативное
  Range-вещание с поддержкой перемотки в браузере.
- Избранное с мгновенным откликом.
- Удаление трека из базы и с диска.
- Адаптивный интерфейс для телефона, планшета и десктопа.
- Без Docker: venv + systemd + Caddy/nginx + PostgreSQL.

## Стек

| Слой | Технологии |
| --- | --- |
| Backend | Python 3.12+, FastAPI, uvicorn, psycopg 3, Pydantic Settings |
| База | PostgreSQL 14+ (нужен `gen_random_uuid()`) |
| Frontend | React 19, Vite 8, TypeScript, React Router, Zustand |
| Стили | Обычный CSS, тёмная тема, `lucide-react` |
| Аудио | MP3, HTTP Range через `FileResponse` |

## Структура

```
app/                 FastAPI-приложение
  migrations/        нумерованные SQL-миграции
  static/            собранный фронтенд (генерируется, в git не хранится)
  api_*.py           HTTP-роутеры
  auth.py            Argon2, сессии, лимит входа
  tracks.py          запросы библиотеки
  uploads.py         приём MP3, теги, обложки, SHA-256
  media.py           вещание аудио и обложек
web/                 исходники React-приложения
  src/features/      плеер, избранное, загрузка, уведомления
  src/pages/         вход, библиотека, избранное
tests/               pytest + временный кластер PostgreSQL
deploy/              unit systemd, Caddyfile, nginx.conf, backup.sh
DEPLOY.md            пошаговый ручной деплой на Ubuntu/Debian
```

## Быстрый старт (разработка)

Нужны Python 3.12+, Node.js 22+ и PostgreSQL.

```bash
# 1. База данных
sudo -u postgres psql -c "create user muzik password 'muzik';"
sudo -u postgres createdb -O muzik muzik

# 2. Конфигурация и зависимости
cp .env.example .env
make install-dev

# 3. Схема и администратор
make migrate
make admin          # спросит пароль

# 4. Backend: http://127.0.0.1:8000
make dev

# 5. Frontend: http://localhost:5173 (в другом терминале)
make web-install
make web-dev
```

Vite проксирует `/api` и `/healthz` на `127.0.0.1:8000`, поэтому cookie-сессия
работает и в dev-режиме. Для проверки production-сборки:

```bash
make build          # собирает web в app/static
make dev            # открыть http://127.0.0.1:8000
```

## Конфигурация

Все переменные читаются из `.env` и окружения с префиксом `MUZIK_`.

| Переменная | По умолчанию | Назначение |
| --- | --- | --- |
| `MUZIK_ENV` | `dev` | `dev` или `prod`; в `prod` включаются CSP, HSTS и проверка Origin |
| `MUZIK_DATABASE_URL` | — | строка подключения PostgreSQL, обязательна |
| `MUZIK_DATA_DIR` | `./data` | MP3, обложки и временные файлы |
| `MUZIK_STATIC_DIR` | `./app/static` | собранный фронтенд |
| `MUZIK_SECURE_COOKIES` | `false` | `true` на HTTPS-сервере |
| `MUZIK_SESSION_DAYS` | `30` | срок жизни сессии |
| `MUZIK_MAX_UPLOAD_MB` | `100` | максимальный размер одного MP3 |
| `MUZIK_LOGIN_RPM` | `5` | попыток входа с одного IP в минуту |
| `MUZIK_LOG_LEVEL` | `INFO` | уровень логов |
| `MUZIK_PUBLIC_ORIGIN` | — | публичный origin, обязателен в `prod`, например `https://music.example.com` |
| `MUZIK_ALLOWED_HOSTS` | `localhost,127.0.0.1,testserver` | список Host через запятую; хост из `PUBLIC_ORIGIN` добавляется автоматически |

Данные раскладываются так:

```
data/
  tracks/    <uuid>.mp3
  covers/    <uuid>.jpg|png|webp
  tmp/       временные загрузки
```

## API

Все `/api/*`, кроме входа, требуют cookie-сессию.

| Метод | Путь | Назначение |
| --- | --- | --- |
| `POST` | `/api/auth/login` | вход, JSON `{username, password}` |
| `POST` | `/api/auth/logout` | выход |
| `GET` | `/api/auth/me` | текущий пользователь |
| `GET` | `/api/tracks` | список: `q`, `sort=newest|title|artist`, `limit`, `offset` |
| `POST` | `/api/tracks?filename=...` | загрузка MP3 сырым телом (`Content-Type: audio/mpeg`) |
| `GET` | `/api/tracks/{id}` | метаданные трека |
| `DELETE` | `/api/tracks/{id}` | удалить трек и файлы |
| `GET` | `/api/tracks/{id}/stream` | аудио, поддержка `Range` |
| `GET` | `/api/tracks/{id}/cover` | обложка |
| `GET` | `/api/favorites` | избранные треки |
| `GET` | `/api/favorites/ids` | только id избранного |
| `PUT` / `DELETE` | `/api/favorites/{id}` | добавить / убрать |
| `GET` | `/api/stats` | количество треков, размер, избранное |
| `GET` | `/healthz` | проверка приложения и БД |

Ошибки возвращаются единообразно:

```json
{"error": {"code": "duplicate_track", "message": "Этот файл уже есть в библиотеке"}}
```

## Проверки

```bash
make lint       # ruff check + format --check
make test       # backend, pytest
make web-test   # frontend, vitest
make check      # lint + два набора тестов
make web-build  # production-сборка фронтенда
```

Backend-тесты сами поднимают временный кластер PostgreSQL через `initdb` и
`pg_ctl`. Нужны установленные бинарники PostgreSQL. Если локальный кластер
поднять нельзя, задайте `TEST_DATABASE_URL` — тесты используют его и очищают
таблицы.

## Деплой

Пошаговая инструкция для Ubuntu/Debian: [DEPLOY.md](DEPLOY.md). Кратко:
`venv` → `npm run build` → systemd → Caddy или nginx с HTTPS → PostgreSQL →
резервные копии.

## Ограничения

- Только MP3; FLAC, транскодирование и PWA не поддерживаются.
- Один администратор, нет регистрации и многопользовательского доступа.
- Нет плейлистов, истории прослушивания и рекомендаций.
- Приложение не скачивает музыку из внешних сервисов. Загружайте только файлы,
  которые у вас есть право хранить.
