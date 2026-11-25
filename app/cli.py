from __future__ import annotations

import argparse
import getpass
import logging
import sys

from app.auth import create_user, set_password
from app.config import Settings
from app.db import Database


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


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(prog="muzik", description="muzik administration")
    sub = parser.add_subparsers(dest="command", required=True)

    sub.add_parser("migrate", help="apply database migrations")

    create = sub.add_parser("create-admin", help="create the admin account")
    create.add_argument("--username", default="admin")
    create.add_argument("--password", help="password (omit to be prompted)")

    reset = sub.add_parser("reset-password", help="change an account password")
    reset.add_argument("--username", default="admin")
    reset.add_argument("--password", help="password (omit to be prompted)")

    args = parser.parse_args(argv)
    db = _connect()
    try:
        if args.command == "migrate":
            print("Миграции применены.")
        elif args.command == "create-admin":
            password = args.password or _read_password()
            with db.connection() as conn:
                user = create_user(conn, args.username, password)
            print(f"Пользователь {user['username']} создан.")
        elif args.command == "reset-password":
            password = args.password or _read_password()
            with db.connection() as conn:
                user = set_password(conn, args.username, password)
            print(f"Пароль для {user['username']} обновлён.")
    except Exception as exc:
        print(f"Ошибка: {exc}", file=sys.stderr)
        raise SystemExit(1) from exc
    finally:
        db.close()


if __name__ == "__main__":
    main()
