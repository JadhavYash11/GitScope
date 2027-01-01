"""Tests for persistent storage configuration, legacy migration, and missing paths."""
from __future__ import annotations

from pathlib import Path
import shutil
import sqlite3

from fastapi.testclient import TestClient
import pytest

from app.database.session import migrate_legacy_data_if_needed


def test_health_reports_persistence_metadata(
    client: TestClient, sample_repo: Path, auth_headers: dict[str, str]
) -> None:
    health = client.get("/api/health")
    assert health.status_code == 200
    data = health.json()
    assert data["status"] == "ok"
    assert "database_path" in data
    assert "data_dir" in data
    assert "managed_repos_dir" in data
    assert data["repository_count"] == 0

    imp = client.post("/api/repositories/import", json={"path": str(sample_repo)}, headers=auth_headers)
    assert imp.status_code == 201
    assert imp.json()["path_exists"] is True

    health_after = client.get("/api/health").json()
    assert health_after["repository_count"] == 1


def test_missing_repository_path_is_handled_gracefully(
    client: TestClient, sample_repo: Path, auth_headers: dict[str, str]
) -> None:
    imp = client.post("/api/repositories/import", json={"path": str(sample_repo)}, headers=auth_headers)
    assert imp.status_code == 201
    repo_id = imp.json()["id"]

    # Remove the local folder after import
    shutil.rmtree(sample_repo)

    # Listing and overview must preserve the record and flag path_exists=False
    repos = client.get("/api/repositories", headers=auth_headers)
    assert repos.status_code == 200
    assert len(repos.json()) == 1
    assert repos.json()[0]["id"] == repo_id
    assert repos.json()[0]["path_exists"] is False

    overview = client.get(f"/api/repositories/{repo_id}/overview", headers=auth_headers)
    assert overview.status_code == 200
    assert overview.json()["repository"]["path_exists"] is False
    assert overview.json()["repository"]["total_commits"] == 5

    # Refresh fails cleanly with HTTP 400 and does NOT delete the registration
    refresh = client.post(f"/api/repositories/{repo_id}/refresh", headers=auth_headers)
    assert refresh.status_code == 400

    still_there = client.get(f"/api/repositories/{repo_id}", headers=auth_headers)
    assert still_there.status_code == 200
    assert still_there.json()["path_exists"] is False


def test_legacy_migration_copies_safely_without_deleting_source(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    import app.database.session as session_mod

    monkeypatch.setattr(session_mod, "DATA_DIR_IS_CUSTOM", False)
    monkeypatch.setattr(session_mod, "DATABASE_URL_IS_CUSTOM", False)

    legacy_dir = tmp_path / "legacy_data"
    legacy_repos = legacy_dir / "repositories" / "DemoRepo"
    legacy_repos.mkdir(parents=True)
    (legacy_repos / "README.md").write_text("# Demo\n", encoding="utf-8")
    legacy_db = legacy_dir / "gitscope.db"

    conn = sqlite3.connect(str(legacy_db))
    conn.execute(
        "CREATE TABLE repositories (id INTEGER PRIMARY KEY, name TEXT, source_path TEXT)"
    )
    conn.execute(
        "INSERT INTO repositories (id, name, source_path) VALUES (?, ?, ?)",
        (1, "DemoRepo", str(legacy_repos.resolve())),
    )
    conn.commit()
    conn.close()

    target_dir = tmp_path / "persistent_data"
    target_db = target_dir / "gitscope.db"
    target_repos = target_dir / "repositories"

    migrated = migrate_legacy_data_if_needed(
        legacy_data_dir=legacy_dir,
        legacy_db_path=legacy_db,
        target_data_dir=target_dir,
        target_db_path=target_db,
        target_repos_dir=target_repos,
    )
    assert migrated is True
    # Original legacy files must remain untouched
    assert legacy_db.exists()
    assert (legacy_repos / "README.md").exists()

    # Migrated copy has repo re-pointed to persistent storage
    assert target_db.exists()
    assert (target_repos / "DemoRepo" / "README.md").exists()
    dst_conn = sqlite3.connect(str(target_db))
    row = dst_conn.execute("SELECT name, source_path FROM repositories WHERE id = 1").fetchone()
    dst_conn.close()
    assert row == ("DemoRepo", str((target_repos / "DemoRepo").resolve()))

    # Re-running migration is a safe no-op
    assert (
        migrate_legacy_data_if_needed(
            legacy_data_dir=legacy_dir,
            legacy_db_path=legacy_db,
            target_data_dir=target_dir,
            target_db_path=target_db,
            target_repos_dir=target_repos,
        )
        is False
    )
