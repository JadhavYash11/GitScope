"""End-to-end tests covering Phases 2–5: intelligence, evolution, learning, analytics, graphs."""
from __future__ import annotations

import io
from pathlib import Path
import zipfile

from fastapi.testclient import TestClient


def test_full_platform_pipeline(
    client: TestClient, sample_repo: Path, auth_headers: dict[str, str]
) -> None:
    imp = client.post("/api/repositories/import", json={"path": str(sample_repo)}, headers=auth_headers)
    assert imp.status_code == 201
    repo_id = imp.json()["id"]

    # Phase 2: Static dependencies (confirmed)
    deps_resp = client.get(f"/api/repositories/{repo_id}/dependencies", headers=auth_headers)
    assert deps_resp.status_code == 200
    deps = deps_resp.json()
    assert deps["evidence_kind"] == "confirmed"
    assert any(
        d["source_path"] == "app.py" and d["target_path"] == "utils/storage.py"
        for d in deps["items"]
    )

    # Phase 2: Change coupling (statistical)
    cpl_resp = client.get(f"/api/repositories/{repo_id}/coupling", headers=auth_headers)
    assert cpl_resp.status_code == 200
    assert cpl_resp.json()["evidence_kind"] == "inferred_statistical"

    # Phase 2: Full unified File Intelligence for app.py
    files_resp = client.get(f"/api/repositories/{repo_id}/files?search=app.py", headers=auth_headers)
    app_file_id = files_resp.json()["items"][0]["id"]
    intel = client.get(
        f"/api/repositories/{repo_id}/files/{app_file_id}/intelligence", headers=auth_headers
    ).json()
    assert intel["complexity"]["supported"] is True
    assert intel["complexity"]["lines_of_code"] >= 2
    assert any(e["name"] == "main" for e in intel["entities"])
    assert any(d["target_path"] == "utils/storage.py" for d in intel["static_dependencies"]["imports"])
    assert intel["impact"]["summary"]["direct_dependencies"] >= 1

    # Phase 3: Snapshot comparison (earliest commit vs HEAD)
    refs = client.get(f"/api/repositories/{repo_id}/snapshots/refs", headers=auth_headers).json()
    assert len(refs["commits"]) == 5
    earliest_sha = refs["commits"][-1]["sha"]
    latest_sha = refs["commits"][0]["sha"]
    cmp_resp = client.post(
        f"/api/repositories/{repo_id}/snapshots/compare",
        json={"ref_a": earliest_sha, "ref_b": latest_sha},
        headers=auth_headers,
    )
    assert cmp_resp.status_code == 200
    cmp_data = cmp_resp.json()
    assert "web/index.ts" in cmp_data["diff"]["added_files"]
    assert "tests/test_storage.py" in cmp_data["diff"]["added_files"]
    assert cmp_data["summary"]["files_added"] >= 2
    assert cmp_data["summary"]["loc_delta"] > 0

    # Phase 3: Evolution timeline
    evo = client.get(f"/api/repositories/{repo_id}/evolution", headers=auth_headers).json()
    assert evo["total_commits"] == 5
    assert len(evo["events"]) == 5

    # Phase 4: Learning Hub + persistent progress
    lp = client.get(f"/api/repositories/{repo_id}/learning-path", headers=auth_headers).json()
    assert lp["total_stages"] == 6
    assert lp["completed_stages"] == 0
    upd = client.post(
        f"/api/repositories/{repo_id}/learning-path/progress",
        json={"stage_key": "stage_1_repository", "completed": True, "score": 100},
        headers=auth_headers,
    )
    assert upd.status_code == 200
    assert upd.json()["completed_stages"] == 1
    assert upd.json()["completion_percentage"] == 17

    # Phase 5: Analytics (hotspots, ownership, directory activity)
    analytics = client.get(f"/api/repositories/{repo_id}/analytics", headers=auth_headers).json()
    assert analytics["summary"]["parsed_files"] >= 3
    assert len(analytics["hotspots"]) >= 4
    assert len(analytics["ownership"]) >= 4
    assert len(analytics["directory_activity"]) >= 2

    # Phase 5: All relationship & contributor graph types
    for gtype in ("static-dependencies", "change-coupling", "module-dependencies", "contributor-network"):
        g_resp = client.get(f"/api/repositories/{repo_id}/graphs/{gtype}", headers=auth_headers)
        assert g_resp.status_code == 200, f"{gtype} failed: {g_resp.text}"
        g = g_resp.json()
        assert g["graph_type"] == gtype
        assert "evidence_note" in g["meta"]


def test_zip_import(client: TestClient, auth_headers: dict[str, str]) -> None:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("demo-zip/main.py", "def run():\n    return 42\n")
        zf.writestr("demo-zip/README.md", "# Zip Demo\n")
    buf.seek(0)

    resp = client.post(
        "/api/repositories/import/zip",
        files={"file": ("demo-zip.zip", buf.getvalue(), "application/zip")},
        data={"name": "zip-demo"},
        headers=auth_headers,
    )
    assert resp.status_code == 201, resp.text
    data = resp.json()
    assert data["name"] == "zip-demo"
    assert data["source_type"] == "zip"
    assert data["total_files"] == 2
