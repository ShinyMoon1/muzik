# Деплой muzik на Ubuntu/Debian

Инструкция рассчитана на ручную установку без Docker: Python venv, systemd,
PostgreSQL, SMTP и Caddy либо nginx. Все команды выполняются на сервере.

muzik — многопользовательский сервис: регистрация, общие плейлисты, история и
админ-панель. Для production нужен SMTP-сервер, иначе приложение не запустится
при включённых регистрации и подтверждении email.

Обозначения:

- `music.example.com` — ваш домен, замените везде на реальный.
- `/srv/muzik` — каталог приложения.
- `muzik` — системный пользователь и одновременно имя базы.

Предполагается Ubuntu 22.04/24.04 или Debian 12 с `sudo`.

## 0. Что понадобится

- Домен, A/AAAA-запись которого уже указывает на сервер.
- Открытые порты 80 и 443.
- PostgreSQL 14+.
- Python 3.12+.
- Node.js 22+ — только для сборки фронтенда (можно собрать локально и
  скопировать `app/static`, тогда Node на сервере не нужен).
- SMTP-аккаунт для подтверждения email и сброса пароля (например, собственный
  Postfix, Mailgun, SendGrid, Яндекс 360 или другой провайдер). Без SMTP
  оставьте `MUZIK_REGISTRATION_ENABLED=false` либо
  `MUZIK_EMAIL_VERIFICATION=false`.

## 1. Пакеты

```bash
sudo apt update
sudo apt install -y python3 python3-venv python3-pip \
  postgresql postgresql-contrib git curl ufw
```

Node.js 22 (если собираете на сервере):

```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
node --version
```

Caddy устанавливается отдельно (шаг 8). Если выбираете nginx:

```bash
sudo apt install -y nginx certbot python3-certbot-nginx
```

## 2. Пользователь и каталог

```bash
sudo adduser --system --group --home /srv/muzik --shell /usr/sbin/nologin muzik
sudo mkdir -p /srv/muzik
sudo chown muzik:muzik /srv/muzik
```

### Вариант A: git

```bash
sudo -u muzik git clone <URL-репозитория> /srv/muzik
```

### Вариант B: rsync с локальной машины

Выполните локально из корня проекта:

```bash
rsync -av --delete \
  --exclude .venv --exclude node_modules --exclude data \
  --exclude app/static --exclude .env \
  ./ user@server:/srv/muzik/
```

`--delete` удобен для обновлений, но не запускайте его для каталога `data`.
Лучше держать `data` вне синхронизации, как в примере.

## 3. PostgreSQL

```bash
sudo -u postgres psql
```

В psql:

```sql
CREATE USER muzik WITH PASSWORD 'ЗАМЕНИТЕ_НА_СИЛЬНЫЙ_ПАРОЛЬ';
CREATE DATABASE muzik OWNER muzik;
\q
```

Пароль должен быть URL-безопасным (без `@ : / ? #`), иначе закодируйте его в
`MUZIK_DATABASE_URL`. Специальные расширения не нужны: `gen_random_uuid()`
встроен в PostgreSQL 13+.

Проверка:

```bash
psql "postgresql://muzik:ПАРОЛЬ@127.0.0.1:5432/muzik" -c "select version();"
```

## 4. Python-окружение

```bash
cd /srv/muzik
sudo -u muzik python3 -m venv .venv
sudo -u muzik .venv/bin/pip install --upgrade pip
sudo -u muzik .venv/bin/pip install -r requirements.txt
```

Для тестов на сервере (необязательно):

```bash
sudo -u muzik .venv/bin/pip install -r requirements-dev.txt
```

## 5. Сборка фронтенда

```bash
cd /srv/muzik/web
sudo -u muzik npm ci
sudo -u muzik npm run build
```

Результат появится в `/srv/muzik/app/static`. Проверьте:

```bash
ls /srv/muzik/app/static/index.html
```

Если собираете локально, выполните `make build` и скопируйте каталог
`app/static` на сервер. Vite кладёт в сборку хешированные имена, поэтому старые
файлы можно безопасно заменять целиком.

## 6. Переменные окружения

```bash
sudo -u muzik install -m 600 /srv/muzik/.env.example /srv/muzik/.env
sudo -u muzik nano /srv/muzik/.env
```

`install -m 600` создаёт файл сразу с правами `600`, поэтому пароль базы не
бывает доступен другим пользователям даже на время настройки.

Production-пример:

```dotenv
MUZIK_ENV=prod
MUZIK_DATABASE_URL=postgresql://muzik:ПАРОЛЬ@127.0.0.1:5432/muzik
MUZIK_DATA_DIR=/srv/muzik/data
MUZIK_STATIC_DIR=/srv/muzik/app/static
MUZIK_SECURE_COOKIES=true
MUZIK_SESSION_DAYS=30
MUZIK_MAX_UPLOAD_MB=100
MUZIK_LOGIN_RPM=5
MUZIK_AUTH_RPM=10
MUZIK_LOG_LEVEL=INFO
MUZIK_PUBLIC_ORIGIN=https://music.example.com
MUZIK_ALLOWED_HOSTS=music.example.com,localhost,127.0.0.1

MUZIK_REGISTRATION_ENABLED=true
MUZIK_EMAIL_VERIFICATION=true
MUZIK_SMTP_HOST=smtp.example.com
MUZIK_SMTP_PORT=587
MUZIK_SMTP_USERNAME=muzik@example.com
MUZIK_SMTP_PASSWORD=ЗАМЕНИТЕ_НА_ПАРОЛЬ_ПОЧТЫ
MUZIK_SMTP_FROM=muzik@example.com
MUZIK_SMTP_STARTTLS=true
MUZIK_SMTP_SSL=false
MUZIK_SMTP_TIMEOUT=10
```

Важно:

- `MUZIK_PUBLIC_ORIGIN` обязателен в `prod`; схема и домен должны точно
  совпадать с адресом в браузере. От него же строятся ссылки подтверждения
  email и сброса пароля.
- `MUZIK_SECURE_COOKIES=true` обязателен в `prod`: приложение не запустится с
  `false` или без значения. Работайте только через HTTPS.
- В `prod` каждый `POST`/`PUT`/`DELETE` должен приходить с `Origin`, точно
  совпадающим с `MUZIK_PUBLIC_ORIGIN`. Запросы без `Origin` получают
  `403 bad_origin`; это защита от CSRF вторым слоем после `SameSite=Lax`.
- Хост из `MUZIK_PUBLIC_ORIGIN` добавляется в `ALLOWED_HOSTS` автоматически,
  но сам домен всё равно полезно указать явно.
- Значения в `.env` пишите без кавычек и пробелов вокруг `=` — файл читают и
  systemd, и shell-скрипты.
- При `MUZIK_REGISTRATION_ENABLED=true` и `MUZIK_EMAIL_VERIFICATION=true`
  приложение не запустится без `MUZIK_SMTP_HOST` и `MUZIK_SMTP_FROM`.
- Для порта 465 включите `MUZIK_SMTP_SSL=true` и выключите
  `MUZIK_SMTP_STARTTLS`. Для порта 587 оставьте STARTTLS включённым.
- `MUZIK_SMTP_FROM` должен быть адресом, который разрешён вашим SMTP-провайдером,
  иначе письма будут отклоняться.
- Если SMTP временно недоступен, приложение продолжает работать: ошибка
  отправки пишется в журнал, пользователь может запросить письмо повторно.
- `MUZIK_REGISTRATION_ENABLED=false` закрывает публичную регистрацию — новых
  пользователей создаёт администратор через CLI (`create-admin`), после чего
  назначает роли в админ-панели.

Закройте файл от других пользователей (команда `install` выше уже это делает;
проверьте результат):

```bash
sudo chmod 600 /srv/muzik/.env
```

## 7. Миграции и администратор

```bash
cd /srv/muzik
sudo -u muzik .venv/bin/python -m app.cli migrate
sudo -u muzik .venv/bin/python -m app.cli create-admin --username admin --email admin@example.com
```

Команда `create-admin` спросит пароль (минимум 10 символов). Пароль можно
передать флагом `--password`, но тогда он останется в истории shell — лучше не
делать так на сервере. Флаг `--role user` создаёт обычного слушателя.

Можно поступить иначе: запустить сервис и зарегистрировать первый аккаунт через
веб-интерфейс. Первый пользователь в пустой базе автоматически становится
администратором. Дальше регистрация открыта, если
`MUZIK_REGISTRATION_ENABLED=true`.

Сменить пароль позже:

```bash
sudo -u muzik .venv/bin/python -m app.cli reset-password --username admin
```

Если библиотека перенесена из старой однопользовательской версии, заполните
жанр и год у существующих треков по ID3-тегам:

```bash
sudo -u muzik .venv/bin/python -m app.cli backfill-metadata
```

Команда безопасна для повторного запуска: треки с уже заполненными полями
пропускаются.

## 8. systemd

```bash
sudo cp /srv/muzik/deploy/muzik.service /etc/systemd/system/muzik.service
sudo systemctl daemon-reload
sudo systemctl enable --now muzik
sudo systemctl status muzik
```

Логи:

```bash
sudo journalctl -u muzik -f
```

Unit запускает один процесс uvicorn:

```text
.venv/bin/uvicorn --factory app.main:create_app --host 127.0.0.1 --port 8000 --workers 1
```

`--workers 1` важен: лимит попыток входа хранится в памяти процесса. Не
увеличивайте число воркеров без переноса лимитера в общее хранилище.

Если приложение лежит не в `/srv/muzik` или пользователь другой, отредактируйте
`User`, `Group`, `WorkingDirectory`, `EnvironmentFile`, `ExecStart` и
`ReadWritePaths` в unit-файле.

## 9. Обратный прокси и HTTPS

Приложение слушает только `127.0.0.1:8000` — наружу его выпускает прокси.

### Вариант A: Caddy (проще, TLS автоматически)

Установка Caddy — по официальной инструкции:
<https://caddyserver.com/docs/install#debian-ubuntu-raspbian>. На Debian 12
обычно достаточно:

```bash
sudo apt install -y caddy
```

Конфигурация:

```bash
sudo cp /srv/muzik/deploy/Caddyfile /etc/caddy/Caddyfile
sudo nano /etc/caddy/Caddyfile   # замените music.example.com
sudo caddy validate --config /etc/caddy/Caddyfile
sudo systemctl reload caddy
```

Caddy сам получит сертификат Let's Encrypt, когда DNS уже указывает на сервер и
порты 80/443 открыты. Проверка:

```bash
curl -I https://music.example.com/healthz
```

### Вариант B: nginx + certbot

```bash
sudo cp /srv/muzik/deploy/nginx.conf /etc/nginx/sites-available/muzik
sudo nano /etc/nginx/sites-available/muzik   # замените домен
sudo ln -s /etc/nginx/sites-available/muzik /etc/nginx/sites-enabled/muzik
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t
sudo systemctl reload nginx
sudo certbot --nginx -d music.example.com
```

`client_max_body_size 150m` в примере должен быть не меньше
`MUZIK_MAX_UPLOAD_MB`, иначе nginx ответит 413 раньше приложения.
Отдельный `location /api/auth/` с лимитом 64 КБ не даёт отправлять большие
тела на неаутентифицированный вход; Caddy-пример делает то же через
`request_body`. Приложение дополнительно ограничивает `/api/auth/*` до 64 КБ
самостоятельно, в том числе для chunked-запросов.

Не включайте одновременно Caddy и nginx на портах 80/443.

## 10. Firewall

```bash
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw enable
sudo ufw status
```

PostgreSQL и uvicorn наружу не открывайте.

## 11. Проверка

```bash
curl -s https://music.example.com/healthz
# {"status":"ok","db":"ok"}

curl -I https://music.example.com/
# 200, text/html
```

В браузере:

1. Откройте `https://music.example.com`, зарегистрируйте аккаунт или войдите под
   администратором.
2. Проверьте письмо подтверждения (или запросите его повторно) и сброс пароля.
3. Загрузите MP3, проверьте название, исполнителя, жанр, год и обложку.
4. Запустите трек, перемотайте — Range должен работать без полной загрузки.
5. Добавьте трек в избранное и в личный плейлист, обновите страницу — состояние
   сохранилось.
6. Создайте публичный плейлист и проверьте, что его видит второй пользователь.
7. Послушайте треки и проверьте историю и рекомендации.
8. Смените тему в профиле и обновите страницу — тема сохранилась.
9. В админ-панели назначьте второго администратора, заблокируйте тестового
   пользователя и убедитесь, что его сессия перестала работать.
10. Попробуйте снять последнего администратора — API должен вернуть ошибку.
11. Удалите трек под администратором — файл исчез из `data/tracks`.

Проверка SMTP: после регистрации или запроса сброса смотрите журнал. При
недоступном SMTP там будет `could not send email`, при dev-режиме без SMTP —
`email preview` с текстом письма и ссылкой.

## 12. Обновления

```bash
cd /srv/muzik
sudo -u muzik git pull                      # или rsync с локальной машины
sudo -u muzik .venv/bin/pip install -r requirements.txt
cd web && sudo -u muzik npm ci && sudo -u muzik npm run build && cd ..
sudo systemctl restart muzik
sudo systemctl status muzik
```

Миграции применяются автоматически при старте приложения. Отдельный
`app.cli migrate` нужен, если хотите применить их до перезапуска. Перед
обновлением сделайте резервную копию.

Если обновляетесь со старой однопользовательской версии, после миграции
запустите `backfill-metadata`, чтобы заполнить жанр и год у старых треков:

```bash
sudo -u muzik .venv/bin/python -m app.cli backfill-metadata
```

Первый аккаунт старой версии сохраняет роль администратора. Существующие
треки, избранное и сессии остаются совместимыми.

## 13. Резервные копии

Скрипт `deploy/backup.sh` сохраняет дамп базы и файлы библиотеки.

```bash
sudo install -m 750 /srv/muzik/deploy/backup.sh /usr/local/bin/muzik-backup
sudo mkdir -p /var/backups/muzik
sudo chown muzik:muzik /var/backups/muzik
sudo chmod 700 /var/backups/muzik
```

Ручной запуск:

```bash
sudo -u muzik bash -c 'set -a; . /srv/muzik/.env; set +a; /usr/local/bin/muzik-backup'
```

Ежедневный cron (от пользователя `muzik`):

```cron
15 3 * * * bash -c 'set -a; . /srv/muzik/.env; set +a; /usr/local/bin/muzik-backup' >> /srv/muzik/data/backup.log 2>&1
```

По умолчанию копии лежат в `/var/backups/muzik`, хранятся 14 дней. Настройки:
`BACKUP_DIR`, `KEEP_DAYS`, `ENV_FILE`. Копии с диска сервера стоит дополнительно
увозить на другую машину или в объектное хранилище.

Дамп базы содержит хеши паролей и активные сессии, а архив — всю библиотеку.
Перед отправкой за пределы сервера шифруйте копии, например
`age -r ВАШ_КЛЮЧ -o muzik.dump.age muzik.dump` или `gpg -c`, и храните ключ
отдельно от резервных копий.

### Восстановление

Остановите сервис, восстановите базу и файлы, запустите снова:

```bash
sudo systemctl stop muzik

# Дамп создан pg_dump -Fc
sudo -u muzik bash -c 'set -a; . /srv/muzik/.env; set +a; \
  pg_restore --clean --if-exists --no-owner -d "$MUZIK_DATABASE_URL" /var/backups/muzik/muzik-ДАТА.dump'

# Файлы библиотеки
sudo tar -xzf /var/backups/muzik/muzik-data-ДАТА.tar.gz -C /srv/muzik/data
sudo chown -R muzik:muzik /srv/muzik/data

sudo systemctl start muzik
```

Проверьте `healthz`, вход и несколько треков.

## 14. Диагностика

| Симптом | Причина и решение |
| --- | --- |
| `Invalid host header` / 400 | В `MUZIK_ALLOWED_HOSTS` нет домена. Добавьте его и перезапустите сервис. |
| 403 `bad_origin` | `MUZIK_PUBLIC_ORIGIN` не совпадает со схемой/доменом в браузере. Исправьте и перезапустите. |
| Вход не сохраняется, форма возвращается | Нет HTTPS, но `MUZIK_SECURE_COOKIES=true`, либо прокси не передаёт `Host`. Проверьте конфиг прокси и cookie в DevTools. |
| 413 при загрузке | Увеличьте `MUZIK_MAX_UPLOAD_MB` и `client_max_body_size` (nginx). После изменения перезапустите сервис. |
| 502 Bad Gateway | `muzik` не запущен или слушает другой порт: `systemctl status muzik`, `journalctl -u muzik`. |
| 503 на `/healthz` | Нет связи с PostgreSQL: проверьте `MUZIK_DATABASE_URL`, `systemctl status postgresql`. |
| Вместо интерфейса «Фронтенд ещё не собран» | Нет `app/static/index.html` или неверен `MUZIK_STATIC_DIR`. Выполните сборку. |
| 507 при загрузке | Мало места на диске в `MUZIK_DATA_DIR`. |
| Приложение не стартует с ошибкой SMTP | В `prod` включены регистрация и подтверждение email, но не заданы `MUZIK_SMTP_HOST` и `MUZIK_SMTP_FROM`. Заполните их или выключите `MUZIK_EMAIL_VERIFICATION`/`MUZIK_REGISTRATION_ENABLED`. |
| Письма не приходят | Проверьте `journalctl -u muzik`: `could not send email` означает отказ SMTP. Проверьте хост, порт, TLS/SSL, логин и `MUZIK_SMTP_FROM`. |
| Ссылка из письма ведёт не туда | `MUZIK_PUBLIC_ORIGIN` не совпадает с публичным адресом. Исправьте и перезапустите сервис. |
| «Регистрация закрыта» | `MUZIK_REGISTRATION_ENABLED=false`. Включите её или создайте пользователя через `create-admin`. |
| «Нельзя убрать последнего активного администратора» | Сначала назначьте другого администратора в админ-панели. |
| Заблокированный пользователь всё ещё видит сайт | Его сессии удаляются при блокировке; обновите страницу. Если сессия осталась, проверьте, что запрос идёт к тому же серверу и базе. |
| Трек не перематывается | Прокси буферизует ответы. В Caddy стоит `flush_interval -1`, в nginx — `proxy_buffering off`. |
| Порт 8000 занят | Остановите другой процесс или измените порт в unit и прокси. |

## 15. Безопасность

- Сильный уникальный пароль администратора; не передавайте его в командной
  строке.
- Только HTTPS; HSTS и CSP включаются автоматически при `MUZIK_ENV=prod`.
- `.env` с паролями БД и SMTP — `600`, владелец `muzik`.
- Наружу открыты только 22, 80 и 443; PostgreSQL слушает localhost.
- Регулярно обновляйте систему, Python-зависимости и Node-пакеты.
- Резервные копии храните за пределами сервера.
- Регистрация открыта всем, у кого есть адрес сервиса. Если это нежелательно,
  установите `MUZIK_REGISTRATION_ENABLED=false` и создавайте аккаунты через
  `create-admin`.
- Загружать треки может любой авторизованный пользователь. Удаление и
  редактирование метаданных — только администратор. Следите за ролями в
  админ-панели.
- Блокировка пользователя удаляет его сессии. Последнего активного
  администратора нельзя снять или заблокировать.
- SMTP-пароль хранится в `.env`; используйте отдельный аккаунт с правом отправки
  только писем, а не основной пароль почты.
- Дамп базы содержит хеши паролей всех пользователей, email, историю и сессии;
  архив — всю библиотеку. Шифруйте копии перед отправкой за пределы сервера и
  ограничьте доступ к ним.
