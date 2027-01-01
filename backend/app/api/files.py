"""Files and Phase 1 basic file history/intelligence endpoints."""
from __future__ import annotations

from collections import defaultdict
from typing import Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.api.repositories import _get_repo_or_404
from app.database.session import get_db
from app.models.entities import Commit, File, FileChange, User
from app.schemas.repository import (
    FileHistoryEntry,
    FileInfo,
    FileIntelligenceBasic,
    FileListResponse,
)
from app.services.auth import get_current_user

router = APIRouter(prefix="/api/repositories/{repo_id}/files", tags=["files"])


@router.get("", response_model=FileListResponse)
def list_files(
    repo_id: int,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=200),
    search: Optional[str] = Query(default=None),
    language: Optional[str] = Query(default=None),
    directory: Optional[str] = Query(default=None),
    include_deleted: bool = Query(default=False),
    sort_by: str = Query(default="commits", pattern="^(commits|path|size|churn)$"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FileListResponse:
    _get_repo_or_404(db, repo_id, current_user)

    stmt = select(File).where(File.repository_id == repo_id)
    count_stmt = select(func.count(File.id)).where(File.repository_id == repo_id)

    if not include_deleted:
        stmt = stmt.where(File.is_tracked.is_(True))
        count_stmt = count_stmt.where(File.is_tracked.is_(True))

    if search and search.strip():
        term = f"%{search.strip()}%"
        cond = or_(File.path.ilike(term), File.name.ilike(term))
        stmt = stmt.where(cond)
        count_stmt = count_stmt.where(cond)

    if language and language.strip():
        stmt = stmt.where(File.language == language.strip())
        count_stmt = count_stmt.where(File.language == language.strip())

    if directory and directory.strip():
        dir_val = directory.strip().rstrip("/")
        cond = or_(File.directory == dir_val, File.directory.startswith(f"{dir_val}/"))
        stmt = stmt.where(cond)
        count_stmt = count_stmt.where(cond)

    order_clause = {
        "commits": (File.commit_count.desc(), File.path.asc()),
        "path": (File.path.asc(),),
        "size": (File.size_bytes.desc(), File.path.asc()),
        "churn": ((File.total_additions + File.total_deletions).desc(), File.path.asc()),
    }[sort_by]

    total = db.scalar(count_stmt) or 0
    offset = (page - 1) * page_size
    files = list(db.scalars(stmt.order_by(*order_clause).offset(offset).limit(page_size)))

    return FileListResponse(
        items=[FileInfo.model_validate(f) for f in files],
        total=total,
        page=page,
        page_size=page_size,
        has_more=(offset + len(files)) < total,
    )


@router.get("/{file_id}/history", response_model=List[FileHistoryEntry])
def get_file_history(
    repo_id: int,
    file_id: int,
    limit: int = Query(default=100, ge=1, le=500),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> List[FileHistoryEntry]:
    _get_repo_or_404(db, repo_id, current_user)
    file_obj = db.scalar(select(File).where(File.repository_id == repo_id, File.id == file_id))
    if file_obj is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"File {file_id} not found in repository {repo_id}.",
        )

    rows = db.execute(
        select(FileChange, Commit)
        .join(Commit, FileChange.commit_id == Commit.id)
        .where(FileChange.repository_id == repo_id, FileChange.file_id == file_id)
        .order_by(Commit.committed_at.desc())
        .limit(limit)
    ).all()

    return [
        FileHistoryEntry(
            commit_id=commit.id,
            sha=commit.sha,
            short_sha=commit.short_sha,
            author_name=commit.author_name,
            author_email=commit.author_email,
            subject=commit.subject,
            committed_at=commit.committed_at,
            change_type=fc.change_type,
            additions=fc.additions,
            deletions=fc.deletions,
            old_path=fc.old_path,
            is_binary=fc.is_binary,
        )
        for fc, commit in rows
    ]


@router.get("/{file_id}/intelligence")
def get_file_intelligence(
    repo_id: int,
    file_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    repo = _get_repo_or_404(db, repo_id, current_user)
    file_obj = db.scalar(select(File).where(File.repository_id == repo_id, File.id == file_id))
    if file_obj is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"File {file_id} not found in repository {repo_id}.",
        )

    from app.services.intelligence_service import get_full_file_intelligence

    return get_full_file_intelligence(db, repo, file_obj)
