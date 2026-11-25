#!/usr/bin/env bash
# Backup the muzik database and library files.
#
# Usage:
#   sudo -u muzik bash -c 'set -a; . /srv/muzik/.env; set +a; ./deploy/backup.sh'
#
# Optional environment:
#   BACKUP_DIR  destination (default /var/backups/muzik)
#   KEEP_DAYS   retention in days (default 14)
#   ENV_FILE    env file to source (default /srv/muzik/.env)
#
# Requires pg_dump from the postgresql-client package.

set -euo pipefail
umask 077

ENV_FILE="${ENV_FILE:-/srv/muzik/.env}"
if [[ -f "$ENV_FILE" ]]; then
    set -a
    # shellcheck disable=SC1090
    . "$ENV_FILE"
    set +a
fi

: "${MUZIK_DATABASE_URL:?MUZIK_DATABASE_URL is not set}"

DATA_DIR="${MUZIK_DATA_DIR:-/srv/muzik/data}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/muzik}"
KEEP_DAYS="${KEEP_DAYS:-14}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"

mkdir -p "$BACKUP_DIR"

DB_FILE="$BACKUP_DIR/muzik-$STAMP.dump"
DATA_FILE="$BACKUP_DIR/muzik-data-$STAMP.tar.gz"

pg_dump "$MUZIK_DATABASE_URL" --format=custom --file="$DB_FILE"

paths=()
[[ -d "$DATA_DIR/tracks" ]] && paths+=(tracks)
[[ -d "$DATA_DIR/covers" ]] && paths+=(covers)

if ((${#paths[@]} > 0)); then
    tar -C "$DATA_DIR" --exclude='tmp' -czf "$DATA_FILE" "${paths[@]}"
else
    tar -czf "$DATA_FILE" --files-from /dev/null
fi

sha256sum "$DB_FILE" "$DATA_FILE" >"$BACKUP_DIR/checksums-$STAMP.txt"

find "$BACKUP_DIR" -maxdepth 1 -type f -mtime +"$KEEP_DAYS" -delete

printf 'Backup complete: %s\n' "$BACKUP_DIR"
printf '  %s\n  %s\n' "$DB_FILE" "$DATA_FILE"
