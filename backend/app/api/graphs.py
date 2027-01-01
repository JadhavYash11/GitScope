"""Graph API endpoints."""
from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.api.repositories import _get_repo_or_404
from app.config import GRAPH_COMMIT_LIMIT_DEFAULT, GRAPH_COMMIT_LIMIT_MAX
from app.database.session import get_db
from app.models.entities import User
from app.schemas.repository import GraphResponse
from app.services.auth import get_current_user
from app.services.graph_service import build_commit_history_graph

router = APIRouter(prefix="/api/repositories/{repo_id}/graphs", tags=["graphs"])


@router.get("/{graph_type}", response_model=GraphResponse)
def get_graph(
    repo_id: int,
    graph_type: str,
    limit: int = Query(default=GRAPH_COMMIT_LIMIT_DEFAULT, ge=1, le=GRAPH_COMMIT_LIMIT_MAX),
    branch_sha: Optional[str] = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> GraphResponse:
    repo = _get_repo_or_404(db, repo_id, current_user)

    if graph_type == "commit-history":
        return build_commit_history_graph(db, repo, limit=limit, branch_sha=branch_sha)

    if graph_type in ("static-dependencies", "change-coupling", "module-dependencies", "contributor-network"):
        from app.services.intelligence_service import build_relationship_graph

        return build_relationship_graph(db, repo, graph_type=graph_type, limit=limit)

    raise HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail=f"Unknown graph type '{graph_type}'.",
    )
