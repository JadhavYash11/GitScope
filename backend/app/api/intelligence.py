"""Intelligence, evolution, learning, analytics, and remote/ZIP import endpoints."""
from __future__ import annotations

import json
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
from typing import Any, Dict, List, Optional
import zipfile

from fastapi import APIRouter, Depends, File as UploadFileParam, Form, HTTPException, UploadFile, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.analysis_engine.git_analyzer import GitAnalysisError
from app.config import MANAGED_REPOS_DIR, ensure_directories
from app.database.session import get_db
from app.models.entities import Branch, Commit, Relationship, Repository, Tag, User
from app.schemas.repository import RepositorySummary
from app.services.auth import get_current_user
from app.services.intelligence_service import (
    compare_repository_snapshots,
    get_evolution_timeline,
    get_learning_journey,
    get_repository_analytics,
    update_learning_stage_progress,
)
from app.services.repository_service import import_local_repository, serialize_repository

router = APIRouter(prefix="/api/repositories", tags=["intelligence"])


def _get_repo(db: Session, repo_id: int, current_user: User) -> Repository:
    repo = db.get(Repository, repo_id)
    if repo is None or repo.owner_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Repository {repo_id} not found.")
    return repo


class CompareSnapshotsRequest(BaseModel):
    ref_a: str = Field(..., min_length=1, description="Earlier commit SHA, tag, or branch.")
    ref_b: str = Field(..., min_length=1, description="Later commit SHA, tag, or branch.")


class UpdateLearningRequest(BaseModel):
    stage_key: str = Field(..., min_length=1)
    completed: bool = True
    score: Optional[int] = Field(default=None, ge=0, le=100)


class ImportGitHubRequest(BaseModel):
    url: str = Field(..., min_length=10, description="HTTPS GitHub repository URL.")
    name: Optional[str] = Field(default=None, max_length=255)


def _slugify(value: str) -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9._-]+", "-", value.strip()).strip("-")
    return cleaned[:80] or "repository"


@router.post("/import/github", response_model=RepositorySummary, status_code=status.HTTP_201_CREATED)
def import_github_repository(
    payload: ImportGitHubRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> RepositorySummary:
    url = payload.url.strip()
    if not re.match(r"^https://github\.com/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+(?:\.git)?/?$", url):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please provide a valid HTTPS GitHub repository URL (https://github.com/owner/repo).",
        )
    ensure_directories()
    repo_slug = _slugify(payload.name or url.rstrip("/").split("/")[-1].replace(".git", ""))
    target_dir = MANAGED_REPOS_DIR / f"u{current_user.id}-{repo_slug}"
    if target_dir.exists():
        # Reuse existing managed clone by running git fetch/pull safely or fresh re-analysis
        pass
    else:
        try:
            proc = subprocess.run(
                ["git", "clone", "--no-hardlinks", url, str(target_dir)],
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
                shell=False,
                timeout=180,
            )
            if proc.returncode != 0:
                if target_dir.exists():
                    shutil.rmtree(target_dir, ignore_errors=True)
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Git clone failed: {proc.stderr.strip() or 'unknown error'}",
                )
        except subprocess.TimeoutExpired as exc:
            if target_dir.exists():
                shutil.rmtree(target_dir, ignore_errors=True)
            raise HTTPException(status_code=408, detail="Cloning repository timed out.") from exc

    try:
        repo = import_local_repository(
            db,
            raw_path=str(target_dir),
            name=payload.name or repo_slug,
            owner_id=current_user.id,
        )
        repo.source_type = "github"
        db.commit()
        db.refresh(repo)
        return serialize_repository(repo)
    except GitAnalysisError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/import/zip", response_model=RepositorySummary, status_code=status.HTTP_201_CREATED)
async def import_zip_repository(
    file: UploadFile = UploadFileParam(...),
    name: Optional[str] = Form(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> RepositorySummary:
    if not file.filename or not file.filename.lower().endswith(".zip"):
        raise HTTPException(status_code=400, detail="Only .zip archives are supported.")
    ensure_directories()
    repo_slug = _slugify(name or Path(file.filename).stem)
    target_dir = MANAGED_REPOS_DIR / f"u{current_user.id}-zip-{repo_slug}"
    if target_dir.exists():
        shutil.rmtree(target_dir, ignore_errors=True)

    with tempfile.NamedTemporaryFile(suffix=".zip", delete=False) as tmp:
        tmp_path = Path(tmp.name)
        contents = await file.read()
        if len(contents) > 100 * 1024 * 1024:
            raise HTTPException(status_code=400, detail="ZIP archive exceeds 100 MB safety limit.")
        tmp.write(contents)

    try:
        target_dir.mkdir(parents=True, exist_ok=True)
        resolved_target = target_dir.resolve()
        with zipfile.ZipFile(tmp_path, "r") as zf:
            # Strict path-traversal prevention using Path.is_relative_to (avoids prefix collisions)
            for member in zf.infolist():
                member_path = (resolved_target / member.filename).resolve()
                if not member_path.is_relative_to(resolved_target):
                    shutil.rmtree(target_dir, ignore_errors=True)
                    raise HTTPException(status_code=400, detail="ZIP archive contains unsafe paths.")
            zf.extractall(resolved_target)

        # If archive wrapped everything in a single top-level directory, use it
        entries = [e for e in target_dir.iterdir() if e.name != "__MACOSX"]
        repo_root = entries[0] if len(entries) == 1 and entries[0].is_dir() else target_dir

        if not (repo_root / ".git").exists():
            # Initialize a local baseline snapshot commit safely so GitScope can analyze the ZIP source
            subprocess.run(["git", "-C", str(repo_root), "init", "-b", "main"], check=True, shell=False)
            subprocess.run(["git", "-C", str(repo_root), "config", "user.name", "GitScope Archive"], check=True, shell=False)
            subprocess.run(["git", "-C", str(repo_root), "config", "user.email", "archive@gitscope.local"], check=True, shell=False)
            subprocess.run(["git", "-C", str(repo_root), "add", "."], check=True, shell=False)
            subprocess.run(["git", "-C", str(repo_root), "commit", "-m", "Imported ZIP archive snapshot"], check=True, shell=False)

        repo = import_local_repository(
            db,
            raw_path=str(repo_root),
            name=name or repo_slug,
            owner_id=current_user.id,
        )
        repo.source_type = "zip"
        db.commit()
        db.refresh(repo)
        return serialize_repository(repo)
    except zipfile.BadZipFile as exc:
        shutil.rmtree(target_dir, ignore_errors=True)
        raise HTTPException(status_code=400, detail="Uploaded file is not a valid ZIP archive.") from exc
    finally:
        tmp_path.unlink(missing_ok=True)


@router.get("/{repo_id}/dependencies")
def get_dependencies(
    repo_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    _get_repo(db, repo_id, current_user)
    rows = list(
        db.scalars(
            select(Relationship).where(
                Relationship.repository_id == repo_id,
                Relationship.relationship_type == "static_dependency",
            )
        )
    )
    items = [
        {
            "id": r.id,
            "source_path": r.source_path,
            "target_path": r.target_path,
            "weight": r.weight,
            "evidence_kind": r.evidence_kind,
            "evidence": json.loads(r.evidence_json or "{}"),
        }
        for r in rows
    ]
    return {"total": len(items), "evidence_kind": "confirmed", "items": items}


@router.get("/{repo_id}/coupling")
def get_coupling(
    repo_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    _get_repo(db, repo_id, current_user)
    rows = list(
        db.scalars(
            select(Relationship)
            .where(
                Relationship.repository_id == repo_id,
                Relationship.relationship_type == "change_coupling",
            )
            .order_by(Relationship.weight.desc())
        )
    )
    items = [
        {
            "id": r.id,
            "source_path": r.source_path,
            "target_path": r.target_path,
            "coupling_ratio": r.weight,
            "evidence_kind": r.evidence_kind,
            "evidence": json.loads(r.evidence_json or "{}"),
        }
        for r in rows
    ]
    return {
        "total": len(items),
        "evidence_kind": "inferred_statistical",
        "note": "Co-change coupling is statistical historical correlation, not static imports.",
        "items": items,
    }


@router.get("/{repo_id}/snapshots/refs")
def list_snapshot_refs(
    repo_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    _get_repo(db, repo_id, current_user)
    branches = [
        {"name": b.name, "commit_sha": b.commit_sha, "is_default": b.is_default}
        for b in db.scalars(
            select(Branch).where(Branch.repository_id == repo_id, Branch.is_remote.is_(False))
        )
    ]
    tags = [
        {"name": t.name, "commit_sha": t.commit_sha}
        for t in db.scalars(select(Tag).where(Tag.repository_id == repo_id))
    ]
    commits = [
        {
            "sha": c.sha,
            "short_sha": c.short_sha,
            "subject": c.subject,
            "committed_at": c.committed_at.isoformat(),
        }
        for c in db.scalars(
            select(Commit)
            .where(Commit.repository_id == repo_id)
            .order_by(Commit.committed_at.desc())
            .limit(100)
        )
    ]
    return {"branches": branches, "tags": tags, "commits": commits}


@router.post("/{repo_id}/snapshots/compare")
def compare_repo_snapshots(
    repo_id: int,
    payload: CompareSnapshotsRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    repo = _get_repo(db, repo_id, current_user)
    try:
        return compare_repository_snapshots(db, repo, ref_a=payload.ref_a.strip(), ref_b=payload.ref_b.strip())
    except GitAnalysisError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


@router.get("/{repo_id}/evolution")
def get_repo_evolution(
    repo_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    repo = _get_repo(db, repo_id, current_user)
    return get_evolution_timeline(db, repo)


@router.get("/{repo_id}/analytics")
def get_repo_analytics_endpoint(
    repo_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    repo = _get_repo(db, repo_id, current_user)
    return get_repository_analytics(db, repo)


@router.get("/{repo_id}/learning-path")
def get_repo_learning_path(
    repo_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    repo = _get_repo(db, repo_id, current_user)
    return get_learning_journey(db, repo)


@router.get("/{repo_id}/branches-explorer")
def get_branches_explorer(
    repo_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """Return actual Git branches with their real reachable commits, tags, merges, and divergence info."""
    repo = _get_repo(db, repo_id, current_user)
    branches = list(
        db.scalars(
            select(Branch)
            .where(Branch.repository_id == repo_id, Branch.is_remote.is_(False))
            .order_by(Branch.is_default.desc(), Branch.name.asc())
        )
    )
    tags = list(db.scalars(select(Tag).where(Tag.repository_id == repo_id)))
    all_commits = list(
        db.scalars(
            select(Commit)
            .where(Commit.repository_id == repo_id)
            .order_by(Commit.committed_at.asc())
        )
    )
    by_sha = {c.sha: c for c in all_commits}
    tags_by_sha: Dict[str, List[str]] = {}
    for t in tags:
        tags_by_sha.setdefault(t.commit_sha, []).append(t.name)

    # Walk parent pointers from each real branch tip to compute true branch membership
    branch_payloads: List[Dict[str, Any]] = []
    commit_branch_membership: Dict[str, List[str]] = {}
    for b in branches:
        reachable: set = set()
        stack = [b.commit_sha]
        while stack:
            cur = stack.pop()
            if cur in reachable or cur not in by_sha:
                continue
            reachable.add(cur)
            parents = json.loads(by_sha[cur].parent_shas_json or "[]")
            for p in parents:
                if p in by_sha and p not in reachable:
                    stack.append(p)
        for sha in reachable:
            commit_branch_membership.setdefault(sha, []).append(b.name)

        ordered_shas = [c.sha for c in all_commits if c.sha in reachable]
        # Limit per-branch display slice to latest 60 commits for clean horizontal readability
        display_shas = ordered_shas[-60:]
        branch_payloads.append(
            {
                "name": b.name,
                "tip_sha": b.commit_sha,
                "is_default": b.is_default,
                "total_commits": len(ordered_shas),
                "commits": [
                    {
                        "sha": by_sha[s].sha,
                        "short_sha": by_sha[s].short_sha,
                        "subject": by_sha[s].subject,
                        "author_name": by_sha[s].author_name,
                        "committed_at": by_sha[s].committed_at.isoformat(),
                        "is_merge": by_sha[s].is_merge,
                        "parent_shas": json.loads(by_sha[s].parent_shas_json or "[]"),
                        "tags": tags_by_sha.get(s, []),
                        "is_tip": s == b.commit_sha,
                        "shared_branches": [
                            bn for bn in commit_branch_membership.get(s, []) if bn != b.name
                        ],
                    }
                    for s in display_shas
                ],
            }
        )

    # Identify real branch divergence / common ancestor hints between default branch and others
    default_branch = next((b for b in branch_payloads if b["is_default"]), None)
    default_set = {c["sha"] for c in (default_branch["commits"] if default_branch else [])}
    for b in branch_payloads:
        if b["is_default"]:
            b["common_ancestor_sha"] = None
            b["unique_commits_count"] = 0
        else:
            shared = [c["sha"] for c in b["commits"] if c["sha"] in default_set]
            b["common_ancestor_sha"] = shared[-1] if shared else None
            b["unique_commits_count"] = sum(1 for c in b["commits"] if c["sha"] not in default_set)

    return {
        "repository_id": repo.id,
        "default_branch": repo.default_branch,
        "total_branches": len(branches),
        "total_tags": len(tags),
        "branches": branch_payloads,
    }


@router.post("/{repo_id}/learning-path/progress")
def save_repo_learning_progress(
    repo_id: int,
    payload: UpdateLearningRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    repo = _get_repo(db, repo_id, current_user)
    return update_learning_stage_progress(
        db,
        repo,
        stage_key=payload.stage_key,
        completed=payload.completed,
        score=payload.score,
    )
