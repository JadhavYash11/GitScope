"""Commit history API endpoints."""
from __future__ import annotations

import json
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.api.repositories import _get_repo_or_404
from app.database.session import get_db
from app.models.entities import Commit, FileChange, User
from app.schemas.repository import CommitDetail, CommitListResponse, FileChangeInfo
from app.services.auth import get_current_user
from app.services.repository_service import serialize_commit

router = APIRouter(prefix="/api/repositories/{repo_id}/commits", tags=["commits"])


@router.get("", response_model=CommitListResponse)
def list_commits(
    repo_id: int,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=200),
    search: Optional[str] = Query(default=None),
    author: Optional[str] = Query(default=None),
    merges_only: bool = Query(default=False),
    commit_type: Optional[str] = Query(default=None, pattern="^(all|merge|normal)$"),
    date_from: Optional[str] = Query(default=None),
    date_to: Optional[str] = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> CommitListResponse:
    _get_repo_or_404(db, repo_id, current_user)

    stmt = select(Commit).where(Commit.repository_id == repo_id)
    count_stmt = select(func.count(Commit.id)).where(Commit.repository_id == repo_id)

    if search and search.strip():
        term = f"%{search.strip()}%"
        cond = or_(
            Commit.sha.ilike(term),
            Commit.subject.ilike(term),
            Commit.author_name.ilike(term),
            Commit.author_email.ilike(term),
        )
        stmt = stmt.where(cond)
        count_stmt = count_stmt.where(cond)

    if author and author.strip():
        term = f"%{author.strip()}%"
        cond = or_(Commit.author_email.ilike(term), Commit.author_name.ilike(term))
        stmt = stmt.where(cond)
        count_stmt = count_stmt.where(cond)

    if merges_only or commit_type == "merge":
        stmt = stmt.where(Commit.is_merge.is_(True))
        count_stmt = count_stmt.where(Commit.is_merge.is_(True))
    elif commit_type == "normal":
        stmt = stmt.where(Commit.is_merge.is_(False))
        count_stmt = count_stmt.where(Commit.is_merge.is_(False))

    if date_from and date_from.strip():
        from datetime import datetime, timezone
        try:
            dt_from = datetime.fromisoformat(date_from.strip()).replace(tzinfo=timezone.utc)
            stmt = stmt.where(Commit.committed_at >= dt_from)
            count_stmt = count_stmt.where(Commit.committed_at >= dt_from)
        except ValueError:
            pass

    if date_to and date_to.strip():
        from datetime import datetime, timedelta, timezone
        try:
            dt_to = datetime.fromisoformat(date_to.strip()).replace(tzinfo=timezone.utc) + timedelta(days=1)
            stmt = stmt.where(Commit.committed_at < dt_to)
            count_stmt = count_stmt.where(Commit.committed_at < dt_to)
        except ValueError:
            pass

    total = db.scalar(count_stmt) or 0
    offset = (page - 1) * page_size
    commits = list(
        db.scalars(stmt.order_by(Commit.committed_at.desc()).offset(offset).limit(page_size))
    )

    return CommitListResponse(
        items=[serialize_commit(c) for c in commits],
        total=total,
        page=page,
        page_size=page_size,
        has_more=(offset + len(commits)) < total,
    )


@router.get("/{commit_ref}", response_model=CommitDetail)
def get_commit_detail(
    repo_id: int,
    commit_ref: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> CommitDetail:
    _get_repo_or_404(db, repo_id, current_user)

    commit = None
    if commit_ref.isdigit():
        commit = db.scalar(
            select(Commit).where(Commit.repository_id == repo_id, Commit.id == int(commit_ref))
        )
    if commit is None:
        commit = db.scalar(
            select(Commit).where(
                Commit.repository_id == repo_id,
                or_(Commit.sha == commit_ref, Commit.sha.startswith(commit_ref)),
            )
        )
    if commit is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Commit '{commit_ref}' was not found in repository {repo_id}.",
        )

    changes = list(
        db.scalars(
            select(FileChange)
            .where(FileChange.commit_id == commit.id)
            .order_by(FileChange.file_path.asc())
        )
    )
    base = serialize_commit(commit)
    return CommitDetail(
        **base.model_dump(),
        file_changes=[
            FileChangeInfo(
                id=fc.id,
                file_id=fc.file_id,
                file_path=fc.file_path,
                old_path=fc.old_path,
                change_type=fc.change_type,
                additions=fc.additions,
                deletions=fc.deletions,
                is_binary=fc.is_binary,
            )
            for fc in changes
        ],
    )


@router.get("/{commit_ref}/diff")
def get_commit_diff(
    repo_id: int,
    commit_ref: str,
    file_path: Optional[str] = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    """Return read-only unified diff text for a commit (safely truncated for browser rendering)."""
    from pathlib import Path
    from app.analysis_engine.git_analyzer.analyzer import GitAnalysisError, _run_git

    repo = _get_repo_or_404(db, repo_id, current_user)
    commit = db.scalar(
        select(Commit).where(
            Commit.repository_id == repo_id,
            or_(Commit.sha == commit_ref, Commit.sha.startswith(commit_ref)),
        )
    )
    if commit is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Commit '{commit_ref}' was not found in repository {repo_id}.",
        )

    args = ["show", "--no-color", "--patch", "-M", "--format=", commit.sha]
    if file_path and file_path.strip():
        args.extend(["--", file_path.strip()])

    try:
        diff_text = _run_git(Path(repo.source_path), args, timeout=20)
    except GitAnalysisError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    max_chars = 150_000
    truncated = len(diff_text) > max_chars
    if truncated:
        diff_text = diff_text[:max_chars]

    return {
        "sha": commit.sha,
        "short_sha": commit.short_sha,
        "file_path": file_path,
        "diff": diff_text,
        "truncated": truncated,
    }
