"""Repository management and overview API endpoints."""
from __future__ import annotations

import logging
from typing import List

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.analysis_engine.git_analyzer import GitAnalysisError
from app.database.session import get_db
from app.models.entities import Repository, User
from app.schemas.repository import (
    ImportRepositoryRequest,
    RepositoryOverview,
    RepositorySummary,
)
from app.services.auth import get_current_user
from app.services.repository_service import (
    build_repository_overview,
    import_local_repository,
    refresh_repository_analysis,
    serialize_repository,
)

logger = logging.getLogger("gitscope.api.repositories")

router = APIRouter(prefix="/api/repositories", tags=["repositories"])


def _get_repo_or_404(db: Session, repo_id: int, current_user: User) -> Repository:
    repo = db.get(Repository, repo_id)
    if repo is None or repo.owner_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Repository with id {repo_id} was not found.",
        )
    return repo


@router.get("", response_model=List[RepositorySummary])
def list_repositories(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> List[RepositorySummary]:
    repos = list(
        db.scalars(
            select(Repository)
            .where(Repository.owner_id == current_user.id)
            .order_by(Repository.updated_at.desc(), Repository.id.desc())
        )
    )
    return [serialize_repository(r) for r in repos]


@router.post("/import", response_model=RepositorySummary, status_code=status.HTTP_201_CREATED)
def import_repository(
    payload: ImportRepositoryRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> RepositorySummary:
    try:
        repo = import_local_repository(
            db,
            raw_path=payload.path,
            name=payload.name,
            owner_id=current_user.id,
        )
    except GitAnalysisError as exc:
        logger.warning("Failed to import repository path=%s: %s", payload.path, exc)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc
    logger.info(
        "Registered repository id=%d (%s) for user_id=%d at %s",
        repo.id,
        repo.name,
        current_user.id,
        repo.source_path,
    )
    return serialize_repository(repo)


@router.get("/{repo_id}", response_model=RepositorySummary)
def get_repository(
    repo_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> RepositorySummary:
    repo = _get_repo_or_404(db, repo_id, current_user)
    return serialize_repository(repo)


@router.get("/{repo_id}/overview", response_model=RepositoryOverview)
def get_repository_overview(
    repo_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> RepositoryOverview:
    repo = _get_repo_or_404(db, repo_id, current_user)
    return build_repository_overview(db, repo)


@router.post("/{repo_id}/refresh", response_model=RepositorySummary)
def refresh_repository(
    repo_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> RepositorySummary:
    repo = _get_repo_or_404(db, repo_id, current_user)
    try:
        updated = refresh_repository_analysis(db, repo)
    except GitAnalysisError as exc:
        logger.warning("Failed to refresh repository id=%d (%s): %s", repo.id, repo.source_path, exc)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc
    logger.info("Refreshed repository id=%d (%s)", updated.id, updated.name)
    return serialize_repository(updated)


@router.delete("/{repo_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_repository(
    repo_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    repo = _get_repo_or_404(db, repo_id, current_user)
    logger.info("Removing repository registration id=%d (%s) from database", repo.id, repo.name)
    db.delete(repo)
    db.commit()
