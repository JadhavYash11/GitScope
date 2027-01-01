"""Contributors API endpoints."""
from __future__ import annotations

from typing import List

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.repositories import _get_repo_or_404
from app.database.session import get_db
from app.models.entities import Contributor, User
from app.schemas.repository import ContributorInfo
from app.services.auth import get_current_user

router = APIRouter(prefix="/api/repositories/{repo_id}/contributors", tags=["contributors"])


@router.get("", response_model=List[ContributorInfo])
def list_contributors(
    repo_id: int,
    limit: int = Query(default=100, ge=1, le=500),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> List[ContributorInfo]:
    _get_repo_or_404(db, repo_id, current_user)
    contributors = list(
        db.scalars(
            select(Contributor)
            .where(Contributor.repository_id == repo_id)
            .order_by(Contributor.commit_count.desc(), Contributor.name.asc())
            .limit(limit)
        )
    )
    return [ContributorInfo.model_validate(c) for c in contributors]
