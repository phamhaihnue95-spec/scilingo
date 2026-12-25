"""Database engine, session factory, and schema translation helpers."""

from __future__ import annotations

from collections.abc import Generator
from typing import Any

from sqlalchemy import Engine, create_engine, event
from sqlalchemy.engine import make_url
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import get_settings

SCHEMA_TRANSLATION_MAP: dict[str, str | None] = {
    "identity_billing": None,
    "curriculum": None,
    "learning": None,
    "lms": None,
}


class Base(DeclarativeBase):
    """Shared declarative base for all Bounded Context ORM models."""


def build_postgres_engine_kwargs(database_url: str, kwargs: dict[str, Any]) -> dict[str, Any]:
    """Build SQLAlchemy engine kwargs hardened for Supabase poolers and SSL."""
    engine_kwargs = dict(kwargs)
    connect_args = dict(engine_kwargs.pop("connect_args", None) or {})
    parsed = make_url(database_url)
    host = (parsed.host or "").lower()
    port = parsed.port
    query = parsed.query

    connect_args.setdefault("connect_timeout", 10)

    is_supabase = host.endswith(".supabase.co") or host.endswith(".supabase.com")
    if is_supabase and "sslmode" not in query and "sslmode" not in connect_args:
        connect_args["sslmode"] = "require"

    is_pooler = "pooler.supabase.com" in host or port == 6543
    if is_pooler and "prepare_threshold" not in connect_args:
        connect_args["prepare_threshold"] = None

    engine_kwargs.setdefault("pool_pre_ping", True)
    if "poolclass" not in engine_kwargs:
        engine_kwargs.setdefault("pool_size", 5)
        engine_kwargs.setdefault("max_overflow", 5)
        engine_kwargs.setdefault("pool_recycle", 300)
        engine_kwargs.setdefault("pool_timeout", 20)

    engine_kwargs["connect_args"] = connect_args
    return engine_kwargs


def create_engine_for_url(database_url: str, **kwargs: Any) -> Engine:
    """Create a SQLAlchemy engine supporting both PostgreSQL schemas and SQLite test fallback."""
    if database_url.startswith("sqlite"):
        connect_args = kwargs.pop("connect_args", {"check_same_thread": False})
        engine = create_engine(database_url, connect_args=connect_args, **kwargs)
        engine = engine.execution_options(schema_translate_map=SCHEMA_TRANSLATION_MAP)

        @event.listens_for(engine, "connect")
        def _enable_sqlite_fks(dbapi_connection: Any, _connection_record: Any) -> None:
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.close()

        return engine

    return create_engine(database_url, **build_postgres_engine_kwargs(database_url, kwargs))


_engine: Engine | None = None
_session_factory: sessionmaker[Session] | None = None


def get_engine() -> Engine:
    """Lazily initialize the default application SQLAlchemy engine."""
    global _engine
    if _engine is None:
        settings = get_settings()
        _engine = create_engine_for_url(settings.database_url)
    return _engine


def get_session_factory() -> sessionmaker[Session]:
    """Return a configured sessionmaker bound to the default engine."""
    global _session_factory
    if _session_factory is None:
        _session_factory = sessionmaker(
            bind=get_engine(),
            autoflush=False,
            autocommit=False,
            expire_on_commit=False,
        )
    return _session_factory


def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency yielding a scoped SQLAlchemy session."""
    session = get_session_factory()()
    try:
        yield session
    finally:
        session.close()
