"""SQLAlchemy database engine, session factory, and initialization helpers."""

from __future__ import annotations

import os
import time
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Iterator

from sqlalchemy import create_engine, event, inspect, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker


def get_database_url() -> str:
    """Resolve DATABASE_URL from environment, defaulting to local SQLite."""
    raw = os.environ.get("DATABASE_URL", "").strip()
    if raw:
        # Normalize postgres:// to postgresql+psycopg:// for SQLAlchemy 2.0
        if raw.startswith("postgres://"):
            return "postgresql+psycopg://" + raw[len("postgres://") :]
        if raw.startswith("postgresql://") and "+psycopg" not in raw:
            return "postgresql+psycopg://" + raw[len("postgresql://") :]
        return raw
    data_dir = (Path.cwd() / "data").resolve()
    data_dir.mkdir(parents=True, exist_ok=True)
    return f"sqlite:///{(data_dir / 'evalforge.db').as_posix()}"


def _make_engine(url: str) -> Any:
    if url.startswith("sqlite"):
        # Ensure parent directory exists for file-backed SQLite URLs
        if url.startswith("sqlite:///") and not url.endswith(":memory:"):
            db_path = Path(url[len("sqlite:///") :])
            db_path.parent.mkdir(parents=True, exist_ok=True)
        eng = create_engine(
            url,
            connect_args={"check_same_thread": False},
            pool_pre_ping=True,
        )

        @event.listens_for(eng, "connect")
        def _set_sqlite_pragmas(dbapi_conn: Any, _connection_record: Any) -> None:
            cursor = dbapi_conn.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.execute("PRAGMA journal_mode=WAL")
            cursor.close()

        return eng

    # Warm pool: Neon round-trips are the main API latency on free tiers,
    # so keep connections open instead of reconnecting per request.
    # pool_pre_ping stays on to drop connections Neon closed while idle.
    return create_engine(
        url,
        pool_pre_ping=True,
        pool_size=5,
        max_overflow=5,
        pool_recycle=300,
        pool_timeout=30,
        connect_args={"connect_timeout": 10},
    )


DATABASE_URL = get_database_url()
engine = _make_engine(DATABASE_URL)
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)


class Base(DeclarativeBase):
    """Base class for all EvalForge SQLAlchemy ORM models."""


@contextmanager
def db_session() -> Iterator[Session]:
    """Provide a transactional SQLAlchemy session scope."""
    session = SessionLocal()
    try:
        yield session
        session.commit()
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()


REQUIRED_TABLES = {
    "sessions",
    "evaluation_runs",
    "documents",
    "prompt_versions",
    "experiments",
    "prompt_templates",
}


def _auto_create_tables() -> bool:
    # SQLite local/test convenience only. PostgreSQL (production) schema is
    # owned by Alembic migrations; opt in explicitly only if you know why.
    if os.environ.get("EVALFORGE_AUTO_CREATE_TABLES", "").strip().lower() in ("1", "true", "yes"):
        return True
    return DATABASE_URL.startswith("sqlite")


def init_db() -> None:
    """Create tables for local SQLite; no-op for PostgreSQL (use Alembic)."""
    from . import models  # noqa: F401

    if _auto_create_tables():
        Base.metadata.create_all(bind=engine)


_missing_tables_cache: tuple[float, list[str]] | None = None


def missing_tables() -> list[str]:
    # Schema inspection is several Neon round-trips; health checks hit
    # this constantly, so cache the result briefly.
    global _missing_tables_cache
    now = time.monotonic()
    if _missing_tables_cache and now - _missing_tables_cache[0] < 60:
        return list(_missing_tables_cache[1])
    try:
        existing = set(inspect(engine).get_table_names())
        result = sorted(REQUIRED_TABLES - existing)
    except Exception:
        result = sorted(REQUIRED_TABLES)
    _missing_tables_cache = (now, result)
    return list(result)


def get_database_backend() -> str:
    return "sqlite" if DATABASE_URL.startswith("sqlite") else "postgresql"


def check_db_health() -> bool:
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        return not missing_tables()
    except Exception:
        return False
