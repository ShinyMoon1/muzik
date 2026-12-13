from __future__ import annotations

import logging
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

from psycopg import Connection
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool

logger = logging.getLogger(__name__)

MIGRATIONS_DIR = Path(__file__).resolve().parent / "migrations"
MIGRATION_LOCK_ID = 0x4D555A494B  # "MUZIK"


def _split_sql(script: str) -> list[str]:
    """Split a migration into statements.

    Our migrations are plain DDL without functions or semicolons inside
    literals. Comments are stripped first so a semicolon in a comment cannot
    break the split.
    """
    lines = [line for line in script.splitlines() if not line.lstrip().startswith("--")]
    return [statement.strip() for statement in "\n".join(lines).split(";") if statement.strip()]


class Database:
    def __init__(self, database_url: str) -> None:
        self.pool = ConnectionPool(
            conninfo=database_url,
            min_size=1,
            max_size=10,
            kwargs={"row_factory": dict_row},
            open=False,
        )

    def open(self) -> None:
        self.pool.open(wait=True, timeout=15)

    def close(self) -> None:
        self.pool.close()

    @contextmanager
    def connection(self) -> Iterator[Connection]:
        with self.pool.connection() as conn:
            yield conn

    def migrate(self) -> None:
        """Apply numbered SQL migrations once, guarded by a Postgres advisory lock."""
        with self.pool.connection() as conn:
            acquired = False
            try:
                conn.execute("select pg_advisory_lock(%s)", (MIGRATION_LOCK_ID,))
                acquired = True
                with conn.transaction():
                    conn.execute(
                        """
                        create table if not exists schema_migrations (
                            version text primary key,
                            applied_at timestamptz not null default now()
                        )
                        """
                    )
                    applied = {
                        row["version"]
                        for row in conn.execute("select version from schema_migrations").fetchall()
                    }
                    for path in sorted(MIGRATIONS_DIR.glob("*.sql")):
                        if path.name in applied:
                            continue
                        logger.info("applying migration %s", path.name)
                        for statement in _split_sql(path.read_text(encoding="utf-8")):
                            conn.execute(statement)
                        conn.execute(
                            "insert into schema_migrations (version) values (%s)",
                            (path.name,),
                        )
            finally:
                if acquired:
                    try:
                        conn.execute("select pg_advisory_unlock(%s)", (MIGRATION_LOCK_ID,))
                    except Exception:
                        logger.warning("could not release migration advisory lock", exc_info=True)
