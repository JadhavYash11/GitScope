"""Repository management and overview API endpoints."""
from __future__ import annotations

from typing import List

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.analysis_engine.git_analyzer import GitAnalysisError
from app.database.session import get_db
from app.models.entities import Repository
from app.schemas.repository import (
    ImportRepositoryRequest,
    RepositoryOverview,
    RepositorySummary,
)
from app.services.repository_service import (
    build_repository_overview,
    import_local_repository,
    refresh_repository_analysis,
)

router = APIRouter(prefix="/api/repositories", tags=["repositories"])


def _get_repo_or_404(db: Session, repo_id: int) -> Repository:
    repo = db.get(Repository, repo_id)
    if repo is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Repository with id {repo_id} was not found.",
        )
    return repo


@router.get("", response_model=List[RepositorySummary])
def list_repositories(db: Session = Depends(get_db)) -> List[RepositorySummary]:
    repos = list(
        db.scalars(select(Repository).order_by(Repository.updated_at.desc(), Repository.id.desc()))
    )
    return [RepositorySummary.model_validate(r) for r in repos]


@router.post("/import", response_model=RepositorySummary, status_code=status.HTTP_201_CREATED)
def import_repository(
    payload: ImportRepositoryRequest,
    db: Session = Depends(get_db),
) -> RepositorySummary:
    try:
        repo = import_local_repository(db, raw_path=payload.path, name=payload.name)
    except GitAnalysisError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc
    return RepositorySummary.model_validate(repo)


@router.get("/{repo_id}", response_model=RepositorySummary)
def get_repository(repo_id: int, db: Session = Depends(get_db)) -> RepositorySummary:
    repo = _get_repo_or_404(db, repo_id)
    return RepositorySummary.model_validate(repo)


@router.get("/{repo_id}/overview", response_model=RepositoryOverview)
def get_repository_overview(repo_id: int, db: Session = Depends(get_db)) -> RepositoryOverview:
    repo = _get_repo_or_404(db, repo_id)
    return build_repository_overview(db, repo)


@router.post("/{repo_id}/refresh", response_model=RepositorySummary)
def refresh_repository(repo_id: int, db: Session = Depends(get_db)) -> RepositorySummary:
    repo = _get_repo_or_404(db, repo_id)
    try:
        updated = refresh_repository_analysis(db, repo)
    except GitAnalysisError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc
    return RepositorySummary.model_validate(updated)


@router.delete("/{repo_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_repository(repo_id: int, db: Session = Depends(get_db)) -> None:
    repo = _get_repo_or_404(db, repo_id)
    db.delete(repo)
    db.commit()
