from __future__ import annotations

import argparse
import getpass
import logging
import sys
from pathlib import Path

from mutagen import MutagenError

from app.auth import create_user, set_password
from app.config import Settings
from app.db import Database
from app.uploads import read_genre_year


def _connect() -> Database:
    settings = Settings()
    logging.basicConfig(level=getattr(logging, settings.log_level.upper(), logging.INFO))
    settings.ensure_dirs()
    db = Database(settings.database_url)
    db.open()
    db.migrate()
    return db


def _read_password(confirm: bool = True) -> str:
    password = getpass.getpass("Пароль: ")
    if confirm:
        again = getpass.getpass("Повторите пароль: ")
        if password != again:
            raise SystemExit("Пароли не совпадают")
    return password


def backfill_metadata(db: Database, settings: Settings) -> tuple[int, int]:
    """Fill genre/year for tracks uploaded before metadata extraction existed.

    Returns (updated, skipped). Files may be missing after a manual cleanup;
    those are counted as skipped instead of aborting the whole run.
    """
    updated = 0
    skipped = 0
    with db.connection() as conn:
        rows = conn.execute(
            """
            select id::text as id, file_name
            from tracks
            where genre = '' or release_year is null
            order by created_at asc
            """
        ).fetchall()
        for row in rows:
            path = (settings.tracks_path / row["file_name"]).resolve()
            if not path.is_relative_to(settings.tracks_path.resolve()) or not path.is_file():
                skipped += 1
                continue
            try:
                genre, year = read_genre_year(path)
            except (MutagenError, OSError):
                skipped += 1
                continue
            if not genre and year is None:
                skipped += 1
                continue
            conn.execute(
                """
                update tracks
                set genre = %s, release_year = %s, updated_at = now(),
                    search_text = lower(title || ' ' || artist || ' ' || album || ' ' || %s)
                where id = %s::uuid
                """,
                (genre, year, genre, row["id"]),
            )
            updated += 1
        conn.commit()
    return updated, skipped


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(prog="muzik", description="muzik administration")
    sub = parser.add_subparsers(dest="command", required=True)

    sub.add_parser("migrate", help="apply database migrations")

    create = sub.add_parser("create-admin", help="create an administrator account")
    create.add_argument("--username", default="admin")
    create.add_argument("--email", help="account email (optional)")
    create.add_argument("--role", choices=("admin", "user"), default="admin")
    create.add_argument("--password", help="password (omit to be prompted)")

    reset = sub.add_parser("reset-password", help="change an account password")
    reset.add_argument("--username", default="admin")
    reset.add_argument("--password", help="password (omit to be prompted)")

    backfill = sub.add_parser(
        "backfill-metadata", help="fill genre/year for existing tracks from ID3 tags"
    )
    backfill.add_argument("--data-dir", help="override MUZIK_DATA_DIR for this run")

    args = parser.parse_args(argv)
    settings = Settings()
    if getattr(args, "data_dir", None):
        settings.data_dir = Path(args.data_dir)
    db = _connect()
    try:
        if args.command == "migrate":
            print("Миграции применены.")
        elif args.command == "create-admin":
            password = args.password or _read_password()
            with db.connection() as conn:
                user = create_user(
                    conn,
                    args.username,
                    password,
                    email=args.email,
                    role=args.role,
                )
            print(f"Пользователь {user['username']} создан (роль: {user['role']}).")
        elif args.command == "reset-password":
            password = args.password or _read_password()
            with db.connection() as conn:
                user = set_password(conn, args.username, password)
            print(f"Пароль для {user['username']} обновлён.")
        elif args.command == "backfill-metadata":
            updated, skipped = backfill_metadata(db, settings)
            print(f"Обновлено треков: {updated}, пропущено: {skipped}.")
    except Exception as exc:
        print(f"Ошибка: {exc}", file=sys.stderr)
        raise SystemExit(1) from exc
    finally:
        db.close()


if __name__ == "__main__":
    main()
