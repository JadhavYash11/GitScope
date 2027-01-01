"""End-to-end Phase 1 tests against a controlled local Git repository."""
from __future__ import annotations

from pathlib import Path

from fastapi.testclient import TestClient


def test_health_check(client: TestClient) -> None:
    resp = client.get("/api/health")
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "ok"
    assert data["phase"] == 6


def test_import_validation_rejects_invalid_paths(
    client: TestClient, tmp_path: Path, auth_headers: dict[str, str]
) -> None:
    missing = tmp_path / "does-not-exist"
    r1 = client.post("/api/repositories/import", json={"path": str(missing)}, headers=auth_headers)
    assert r1.status_code == 400
    assert "does not exist" in r1.json()["detail"].lower()

    plain_dir = tmp_path / "not-a-repo"
    plain_dir.mkdir()
    r2 = client.post("/api/repositories/import", json={"path": str(plain_dir)}, headers=auth_headers)
    assert r2.status_code == 400
    assert "not a valid git repository" in r2.json()["detail"].lower()


def test_import_extracts_real_history_and_overview(
    client: TestClient, sample_repo: Path, auth_headers: dict[str, str]
) -> None:
    imp = client.post("/api/repositories/import", json={"path": str(sample_repo)}, headers=auth_headers)
    assert imp.status_code == 201, imp.text
    repo = imp.json()
    repo_id = repo["id"]

    assert repo["name"] == "sample-project"
    assert repo["status"] == "ready"
    assert repo["default_branch"] == "main"
    assert repo["total_commits"] == 5
    assert repo["total_contributors"] == 2
    assert repo["total_files"] == 6
    assert repo["total_branches"] == 2
    assert repo["total_tags"] == 1

    # Overview payload
    ov = client.get(f"/api/repositories/{repo_id}/overview", headers=auth_headers)
    assert ov.status_code == 200
    overview = ov.json()
    assert "Python" in [l["language"] for l in overview["languages"]]
    assert "TypeScript" in [l["language"] for l in overview["languages"]]
    assert "app.py" in overview["entry_points"]
    assert overview["health"]["has_readme"] is True
    assert overview["health"]["has_tests_directory"] is True
    assert overview["health"]["merge_commit_count"] == 1
    assert len(overview["top_contributors"]) == 2
    assert len(overview["activity_timeline"]) >= 1

    # Commits pagination & filtering
    commits_resp = client.get(
        f"/api/repositories/{repo_id}/commits?page=1&page_size=2", headers=auth_headers
    )
    assert commits_resp.status_code == 200
    commits_data = commits_resp.json()
    assert commits_data["total"] == 5
    assert len(commits_data["items"]) == 2
    assert commits_data["has_more"] is True

    merges_resp = client.get(
        f"/api/repositories/{repo_id}/commits?merges_only=true", headers=auth_headers
    )
    assert merges_resp.status_code == 200
    merges = merges_resp.json()["items"]
    assert len(merges) == 1
    assert merges[0]["is_merge"] is True
    assert len(merges[0]["parent_shas"]) == 2
    assert "tag: v0.1.0" in merges[0]["refs"]

    # Commit detail includes changed files
    merge_sha = merges[0]["sha"]
    detail = client.get(f"/api/repositories/{repo_id}/commits/{merge_sha}", headers=auth_headers)
    assert detail.status_code == 200
    assert detail.json()["sha"] == merge_sha

    # Contributors
    contribs = client.get(f"/api/repositories/{repo_id}/contributors", headers=auth_headers).json()
    emails = {c["email"] for c in contribs}
    assert emails == {"alice@example.com", "bob@example.com"}

    # Files & file history/intelligence
    files_resp = client.get(
        f"/api/repositories/{repo_id}/files?search=utils/storage.py", headers=auth_headers
    )
    assert files_resp.status_code == 200
    files_items = files_resp.json()["items"]
    assert len(files_items) == 1
    storage_file = files_items[0]
    assert storage_file["path"] == "utils/storage.py"
    assert storage_file["commit_count"] == 3

    intel_resp = client.get(
        f"/api/repositories/{repo_id}/files/{storage_file['id']}/intelligence", headers=auth_headers
    )
    assert intel_resp.status_code == 200
    intel = intel_resp.json()
    assert len(intel["history"]) == 3
    assert intel["phase_status"]["static_dependencies"] == "available"
    assert intel["phase_status"]["change_coupling"] == "available"
    assert intel["phase_status"]["functions_and_classes"] == "available"
    assert intel["phase_status"]["complexity"] == "available"
    assert intel["phase_status"]["change_impact"] == "available"
    assert any(d["source_path"] == "app.py" for d in intel["static_dependencies"]["imported_by"])

    # Commit History Graph DAG
    graph_resp = client.get(f"/api/repositories/{repo_id}/graphs/commit-history", headers=auth_headers)
    assert graph_resp.status_code == 200
    graph = graph_resp.json()
    assert graph["graph_type"] == "commit-history"
    assert graph["meta"]["total_nodes"] == 5
    assert graph["meta"]["total_edges"] == 5  # 3 linear + 2 merge parents
    assert graph["meta"]["lane_count"] >= 2

    # Unknown graph type returns clear 404
    unknown_graph = client.get(f"/api/repositories/{repo_id}/graphs/does-not-exist", headers=auth_headers)
    assert unknown_graph.status_code == 404

    # Refresh is deterministic & idempotent
    ref = client.post(f"/api/repositories/{repo_id}/refresh", headers=auth_headers)
    assert ref.status_code == 200
    assert ref.json()["total_commits"] == 5

    # Delete repository cascades cleanly
    del_resp = client.delete(f"/api/repositories/{repo_id}", headers=auth_headers)
    assert del_resp.status_code == 204
    assert client.get(f"/api/repositories/{repo_id}", headers=auth_headers).status_code == 404
