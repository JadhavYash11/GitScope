"""Database engine, session factory, safe legacy migration, and schema initialization."""
from __future__ import annotations

import logging
from pathlib import Path
import shutil
import sqlite3
from typing import Generator

from sqlalchemy import create_engine, event, func, inspect, select, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.config import (
    DATA_DIR,
    DATA_DIR_IS_CUSTOM,
    DATABASE_URL,
    DATABASE_URL_IS_CUSTOM,
    DEFAULT_DB_PATH,
    LEGACY_DATA_DIR,
    LEGACY_DB_PATH,
    MANAGED_REPOS_DIR,
    ensure_directories,
    get_database_path,
)

logger = logging.getLogger("gitscope.database")

ensure_directories()

connect_args = {"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {}

engine = create_engine(
    DATABASE_URL,
    connect_args=connect_args,
    future=True,
    pool_pre_ping=True,
)


@event.listens_for(Engine, "connect")
def _set_sqlite_pragma(dbapi_connection, connection_record) -> None:  # type: ignore[no-untyped-def]
    """Enable foreign keys and WAL mode for SQLite reliability & concurrency."""
    if DATABASE_URL.startswith("sqlite"):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.execute("PRAGMA journal_mode=WAL")
        cursor.close()


SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine, future=True)


class Base(DeclarativeBase):
    """Base declarative class for all SQLAlchemy ORM models."""


def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency yielding a database session."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def migrate_legacy_data_if_needed(
    *,
    legacy_data_dir: Path = LEGACY_DATA_DIR,
    legacy_db_path: Path = LEGACY_DB_PATH,
    target_data_dir: Path = DATA_DIR,
    target_db_path: Path = DEFAULT_DB_PATH,
    target_repos_dir: Path = MANAGED_REPOS_DIR,
) -> bool:
    """Safely copy legacy in-repo data to the persistent data directory if not migrated yet.

    Never deletes or modifies legacy files or databases. Uses SQLite's online
    backup API so WAL-mode data is captured consistently.
    """
    if DATA_DIR_IS_CUSTOM or DATABASE_URL_IS_CUSTOM:
        return False
    if legacy_db_path.resolve() == target_db_path.resolve():
        return False
    if target_db_path.exists() or not legacy_db_path.is_file():
        return False

    target_data_dir.mkdir(parents=True, exist_ok=True)
    target_repos_dir.mkdir(parents=True, exist_ok=True)

    # 1. Copy managed repositories non-destructively before updating DB paths
    legacy_repos_dir = legacy_data_dir / "repositories"
    copied_repos: dict[str, str] = {}
    if legacy_repos_dir.is_dir():
        for entry in legacy_repos_dir.iterdir():
            if not entry.is_dir():
                continue
            dest = target_repos_dir / entry.name
            if not dest.exists():
                try:
                    shutil.copytree(entry, dest, symlinks=True)
                    logger.info("Copied managed repository %s -> %s", entry, dest)
                except OSError as exc:
                    logger.warning("Failed to copy legacy managed repository %s: %s", entry, exc)
                    continue
            copied_repos[str(entry.resolve())] = str(dest.resolve())

    # 2. Safely snapshot legacy SQLite DB (including WAL) to a temp file and promote atomically
    tmp_db = target_db_path.with_suffix(".db.migrating")
    try:
        src_conn = sqlite3.connect(f"file:{legacy_db_path}?mode=ro", uri=True)
        dst_conn = sqlite3.connect(str(tmp_db))
        try:
            with dst_conn:
                src_conn.backup(dst_conn)
            # Re-point copied managed repositories to the new persistent storage location
            for old_path, new_path in copied_repos.items():
                dst_conn.execute(
                    "UPDATE repositories SET source_path = ? WHERE source_path = ?",
                    (new_path, old_path),
                )
            dst_conn.commit()
        finally:
            dst_conn.close()
            src_conn.close()
        tmp_db.replace(target_db_path)
    except Exception as exc:
        if tmp_db.exists():
            tmp_db.unlink(missing_ok=True)
        logger.error(
            "Failed to migrate legacy database %s to %s: %s",
            legacy_db_path,
            target_db_path,
            exc,
        )
        return False

    logger.info(
        "Migrated legacy GitScope database from %s to persistent location %s "
        "(original legacy files were left untouched).",
        legacy_db_path,
        target_db_path,
    )
    return True


def init_db() -> None:
    """Ensure persistent storage exists, migrate legacy data once if safe, and create tables."""
    from app.models import entities  # noqa: F401

    ensure_directories()
    migrated = False
    try:
        migrated = migrate_legacy_data_if_needed()
    except OSError as exc:
        logger.warning("Skipping legacy data migration check due to OS error: %s", exc)

    db_path = get_database_path()
    existed_before = db_path.exists() if db_path is not None else True

    Base.metadata.create_all(bind=engine)

    repo_count = 0
    try:
        from app.services.auth import seed_admin_user

        # Safe in-place migration: add repositories.owner_id for existing databases
        inspector = inspect(engine)
        if "repositories" in inspector.get_table_names():
            cols = {c["name"] for c in inspector.get_columns("repositories")}
            if "owner_id" not in cols:
                with engine.begin() as conn:
                    conn.execute(
                        text(
                            "ALTER TABLE repositories ADD COLUMN owner_id INTEGER "
                            "REFERENCES users(id) ON DELETE SET NULL"
                        )
                    )
                logger.info("Added owner_id column to repositories table.")

        with SessionLocal() as db:
            seed_admin_user(db)
            # Assign legacy unowned repositories to the admin user so existing data isn't orphaned
            admin_user = db.scalar(
                select(entities.User).where(entities.User.role == "admin").order_by(entities.User.id.asc())
            )
            if admin_user is not None:
                unowned = list(
                    db.scalars(select(entities.Repository).where(entities.Repository.owner_id.is_(None)))
                )
                if unowned:
                    for repo in unowned:
                        repo.owner_id = admin_user.id
                    db.commit()
                    logger.info(
                        "Assigned %d existing unowned repositories to admin user '%s'.",
                        len(unowned),
                        admin_user.username,
                    )
            repo_count = int(db.scalar(select(func.count(entities.Repository.id))) or 0)
    except Exception as exc:  # pragma: no cover - defensive logging only
        logger.warning("Could not initialize auth seed / repository count during startup: %s", exc)

    if migrated:
        logger.info(
            "GitScope storage initialized from migrated legacy data: data_dir=%s db=%s repos_dir=%s repositories=%d",
            DATA_DIR,
            db_path or DATABASE_URL,
            MANAGED_REPOS_DIR,
            repo_count,
        )
    elif existed_before:
        logger.info(
            "GitScope storage ready (existing database): data_dir=%s db=%s repos_dir=%s repositories=%d",
            DATA_DIR,
            db_path or DATABASE_URL,
            MANAGED_REPOS_DIR,
            repo_count,
        )
    else:
        logger.warning(
            "Created new empty GitScope database at %s (data_dir=%s, repos_dir=%s). "
            "If you have previously added repositories in another location, set "
            "GITSCOPE_DATA_DIR or GITSCOPE_DATABASE_URL to point to that directory.",
            db_path or DATABASE_URL,
            DATA_DIR,
            MANAGED_REPOS_DIR,
        )
