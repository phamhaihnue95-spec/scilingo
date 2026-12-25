"""Deployment configuration tests for Render PostgreSQL URL and CORS parsing."""

from __future__ import annotations

from pathlib import Path

from sqlalchemy import pool

from app.core.config import Settings
from app.core.database import build_postgres_engine_kwargs

REPO_ROOT = Path(__file__).resolve().parent.parent.parent


def test_settings_normalizes_render_postgres_urls() -> None:
    s1 = Settings(database_url="postgres://user:pass@dpg-123:5432/db")
    assert s1.database_url == "postgresql+psycopg://user:pass@dpg-123:5432/db"

    s2 = Settings(database_url="postgresql://user:pass@dpg-123:5432/db")
    assert s2.database_url == "postgresql+psycopg://user:pass@dpg-123:5432/db"

    s3 = Settings(database_url="postgresql+psycopg2://user:pass@aws-0.pooler.supabase.com:5432/db")
    assert s3.database_url == "postgresql+psycopg://user:pass@aws-0.pooler.supabase.com:5432/db"

    s4 = Settings(database_url='  "postgres://user:pass@host:5432/db"  ')
    assert s4.database_url == "postgresql+psycopg://user:pass@host:5432/db"

    s5 = Settings(database_url="  'postgresql://user:pass@host:5432/db'  ")
    assert s5.database_url == "postgresql+psycopg://user:pass@host:5432/db"


def test_build_postgres_engine_kwargs_supabase_session_pooler() -> None:
    url = "postgresql+psycopg://postgres.ref:pw@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres"
    kwargs = build_postgres_engine_kwargs(url, {})
    assert kwargs["pool_pre_ping"] is True
    assert kwargs["pool_size"] == 5
    assert kwargs["max_overflow"] == 5
    assert kwargs["pool_recycle"] == 300
    assert kwargs["pool_timeout"] == 20
    assert kwargs["connect_args"] == {
        "connect_timeout": 10,
        "sslmode": "require",
        "prepare_threshold": None,
    }


def test_build_postgres_engine_kwargs_supabase_transaction_pooler() -> None:
    url = "postgresql+psycopg://postgres.ref:pw@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres"
    kwargs = build_postgres_engine_kwargs(url, {})
    assert kwargs["connect_args"]["sslmode"] == "require"
    assert kwargs["connect_args"]["prepare_threshold"] is None
    assert kwargs["connect_args"]["connect_timeout"] == 10


def test_build_postgres_engine_kwargs_respects_explicit_sslmode() -> None:
    url = (
        "postgresql+psycopg://postgres.ref:pw@aws-0-ap-southeast-1.pooler.supabase.com:5432/"
        "postgres?sslmode=verify-full"
    )
    kwargs = build_postgres_engine_kwargs(url, {})
    assert "sslmode" not in kwargs["connect_args"]
    assert kwargs["connect_args"]["prepare_threshold"] is None


def test_build_postgres_engine_kwargs_nullpool_omits_pool_sizing() -> None:
    url = "postgresql+psycopg://postgres.ref:pw@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres"
    kwargs = build_postgres_engine_kwargs(url, {"poolclass": pool.NullPool})
    assert kwargs["poolclass"] is pool.NullPool
    assert kwargs["pool_pre_ping"] is True
    for key in ("pool_size", "max_overflow", "pool_recycle", "pool_timeout"):
        assert key not in kwargs


def test_settings_parses_csv_and_json_cors_origins() -> None:
    s_csv = Settings(
        cors_origins="https://khtn.scilingo-edu.workers.dev, http://localhost:5173"  # type: ignore[arg-type]
    )
    assert s_csv.cors_origins == [
        "https://khtn.scilingo-edu.workers.dev",
        "http://localhost:5173",
    ]

    s_json = Settings(
        cors_origins='["https://khtn.scilingo-edu.workers.dev"]'  # type: ignore[arg-type]
    )
    assert s_json.cors_origins == ["https://khtn.scilingo-edu.workers.dev"]


def test_default_cors_and_render_yaml_use_cloudflare_worker_origin() -> None:
    default_settings = Settings()
    assert "https://scilingo-edu.pages.dev" in default_settings.cors_origins
    assert "https://khtn.scilingo-edu.workers.dev" in default_settings.cors_origins
    assert all("phamhaihnue95-spec" not in origin for origin in default_settings.cors_origins)

    render_text = (REPO_ROOT / "render.yaml").read_text(encoding="utf-8")
    assert "https://scilingo-edu.pages.dev" in render_text
    assert "https://khtn.scilingo-edu.workers.dev" in render_text
    assert "phamhaihnue95-spec" not in render_text


def test_production_deploy_files_exist() -> None:
    assert (REPO_ROOT / "render.yaml").is_file()
    assert (REPO_ROOT / ".dockerignore").is_file()
    assert (REPO_ROOT / "backend" / "Dockerfile").is_file()
    assert (REPO_ROOT / "backend" / "entrypoint.sh").is_file()
    assert (REPO_ROOT / ".github" / "workflows" / "deploy-cloudflare.yml").is_file()
    assert (REPO_ROOT / "scripts" / "deploy_cloudflare_worker.mjs").is_file()
    assert (REPO_ROOT / "scripts" / "deploy_cloudflare_pages.mjs").is_file()
    assert not (REPO_ROOT / ".github" / "workflows" / "deploy-pages.yml").exists()
