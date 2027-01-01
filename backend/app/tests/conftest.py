"""Pytest fixtures: isolated SQLite database and controlled test Git repository."""
from __future__ import annotations

import os
from pathlib import Path
import subprocess
from typing import Dict, Generator

from fastapi.testclient import TestClient
import pytest
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker

from app.database.session import Base, get_db
from app.main import app


def _git(repo_dir: Path, *args: str, env_extra: Dict[str, str] | None = None) -> str:
    env = {
        **os.environ,
        "GIT_CONFIG_NOSYSTEM": "1",
        "GIT_TERMINAL_PROMPT": "0",
    }
    if env_extra:
        env.update(env_extra)
    proc = subprocess.run(
        ["git", "-C", str(repo_dir), *args],
        check=True,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        env=env,
    )
    return proc.stdout.strip()


@pytest.fixture()
def sample_repo(tmp_path: Path) -> Path:
    """Create a controlled Git repo with known commits, branches, merges, tags, and contributors."""
    repo = tmp_path / "sample-project"
    repo.mkdir()
    _git(repo, "init", "-b", "main")
    _git(repo, "config", "user.name", "Alice Dev")
    _git(repo, "config", "user.email", "alice@example.com")

    alice_env = {
        "GIT_AUTHOR_NAME": "Alice Dev",
        "GIT_AUTHOR_EMAIL": "alice@example.com",
        "GIT_COMMITTER_NAME": "Alice Dev",
        "GIT_COMMITTER_EMAIL": "alice@example.com",
        "GIT_AUTHOR_DATE": "2026-01-10T10:00:00+00:00",
        "GIT_COMMITTER_DATE": "2026-01-10T10:00:00+00:00",
    }
    bob_env = {
        "GIT_AUTHOR_NAME": "Bob Engineer",
        "GIT_AUTHOR_EMAIL": "bob@example.com",
        "GIT_COMMITTER_NAME": "Bob Engineer",
        "GIT_COMMITTER_EMAIL": "bob@example.com",
        "GIT_AUTHOR_DATE": "2026-01-12T12:00:00+00:00",
        "GIT_COMMITTER_DATE": "2026-01-12T12:00:00+00:00",
    }

    # Commit 1: initial structure (with real Python import app.py -> utils/storage.py)
    (repo / "README.md").write_text("# Sample Project\n", encoding="utf-8")
    (repo / "app.py").write_text("from utils.storage import save\n\ndef main():\n    return save('hello')\n", encoding="utf-8")
    (repo / "utils").mkdir()
    (repo / "utils" / "__init__.py").write_text("", encoding="utf-8")
    (repo / "utils" / "storage.py").write_text("def save(data):\n    return True\n", encoding="utf-8")
    _git(repo, "add", ".")
    _git(repo, "commit", "-m", "Initial commit with app and storage", env_extra=alice_env)

    # Commit 2: Bob adds frontend module and updates storage
    (repo / "web").mkdir()
    (repo / "web" / "index.ts").write_text("export const version = '0.1.0';\n", encoding="utf-8")
    (repo / "utils" / "storage.py").write_text(
        "def save(data):\n    return bool(data)\n\ndef load(key):\n    return None\n",
        encoding="utf-8",
    )
    _git(repo, "add", ".")
    _git(repo, "commit", "-m", "Add web entry and load helper", env_extra=bob_env)

    # Branch: feature/temp-cleanup
    _git(repo, "checkout", "-b", "feature/storage-v2")
    alice_env2 = {
        **alice_env,
        "GIT_AUTHOR_DATE": "2026-01-15T09:00:00+00:00",
        "GIT_COMMITTER_DATE": "2026-01-15T09:00:00+00:00",
    }
    (repo / "utils" / "storage.py").write_text(
        "def save(data):\n    if data is None:\n        return False\n    return True\n\ndef load(key):\n    return key\n",
        encoding="utf-8",
    )
    (repo / "tests").mkdir()
    (repo / "tests" / "test_storage.py").write_text("def test_save():\n    assert True\n", encoding="utf-8")
    _git(repo, "add", ".")
    _git(repo, "commit", "-m", "Improve storage validation and add test", env_extra=alice_env2)

    # Back to main: add a doc commit and merge feature branch (--no-ff)
    _git(repo, "checkout", "main")
    bob_env2 = {
        **bob_env,
        "GIT_AUTHOR_DATE": "2026-01-16T14:00:00+00:00",
        "GIT_COMMITTER_DATE": "2026-01-16T14:00:00+00:00",
    }
    (repo / "README.md").write_text("# Sample Project\n\nUpdated documentation.\n", encoding="utf-8")
    _git(repo, "add", "README.md")
    _git(repo, "commit", "-m", "Update README docs", env_extra=bob_env2)

    alice_merge_env = {
        **alice_env,
        "GIT_AUTHOR_DATE": "2026-01-17T16:00:00+00:00",
        "GIT_COMMITTER_DATE": "2026-01-17T16:00:00+00:00",
    }
    _git(
        repo,
        "merge",
        "--no-ff",
        "feature/storage-v2",
        "-m",
        "Merge branch 'feature/storage-v2'",
        env_extra=alice_merge_env,
    )
    _git(repo, "tag", "-a", "v0.1.0", "-m", "Release v0.1.0", env_extra=alice_merge_env)

    return repo


@pytest.fixture()
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Generator[TestClient, None, None]:
    """Yield a FastAPI TestClient wired to a fresh temporary SQLite database and repo dir."""
    db_file = tmp_path / "test_gitscope.db"
    test_data_dir = tmp_path / "data"
    test_repos_dir = test_data_dir / "repositories"
    test_repos_dir.mkdir(parents=True, exist_ok=True)

    import app.config as config_mod
    import app.api.intelligence as intel_mod
    import app.main as main_mod

    monkeypatch.setattr(config_mod, "DATA_DIR", test_data_dir)
    monkeypatch.setattr(config_mod, "MANAGED_REPOS_DIR", test_repos_dir)
    monkeypatch.setattr(intel_mod, "MANAGED_REPOS_DIR", test_repos_dir)
    monkeypatch.setattr(main_mod, "DATA_DIR", test_data_dir)
    monkeypatch.setattr(main_mod, "MANAGED_REPOS_DIR", test_repos_dir)
    monkeypatch.setattr(main_mod, "get_database_path", lambda: db_file.resolve())

    test_engine = create_engine(
        f"sqlite:///{db_file}",
        connect_args={"check_same_thread": False},
        future=True,
    )

    @event.listens_for(test_engine, "connect")
    def _fk(dbapi_connection, connection_record) -> None:  # type: ignore[no-untyped-def]
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=test_engine, future=True)
    from app.models import entities  # noqa: F401

    Base.metadata.create_all(bind=test_engine)

    def _override_get_db() -> Generator[Session, None, None]:
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = _override_get_db
    with TestClient(app) as tc:
        yield tc
    app.dependency_overrides.clear()
    test_engine.dispose()


@pytest.fixture()
def auth_headers(client: TestClient) -> Dict[str, str]:
    """Register a test user via the real auth flow and return Bearer authorization headers."""
    resp = client.post(
        "/api/auth/register",
        json={"username": "test_user", "password": "TestPassword123!"},
    )
    assert resp.status_code == 201, resp.text
    token = resp.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}
