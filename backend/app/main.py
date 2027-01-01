"""GitScope FastAPI application entry point."""
from __future__ import annotations

from contextlib import asynccontextmanager
import logging
from typing import AsyncIterator

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api import auth, commits, contributors, files, graphs, intelligence, repositories
from app.config import CORS_ORIGINS, DATA_DIR, DATABASE_URL, MANAGED_REPOS_DIR, get_database_path
from app.database.session import get_db, init_db
from app.models.entities import Repository

if not logging.getLogger("gitscope").handlers:
    _handler = logging.StreamHandler()
    _handler.setFormatter(logging.Formatter("%(asctime)s %(levelname)s [%(name)s] %(message)s"))
    _gitscope_logger = logging.getLogger("gitscope")
    _gitscope_logger.setLevel(logging.INFO)
    _gitscope_logger.addHandler(_handler)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    init_db()
    yield


app = FastAPI(
    title="GitScope API",
    description=(
        "Local-first, deterministic Git intelligence, code architecture visualization, "
        "software evolution analysis, and repository learning platform."
    ),
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(repositories.router)
app.include_router(commits.router)
app.include_router(contributors.router)
app.include_router(files.router)
app.include_router(graphs.router)
app.include_router(intelligence.router)


@app.get("/api/health", tags=["system"])
def health_check(db: Session = Depends(get_db)) -> dict:
    db_path = get_database_path()
    repo_count = int(db.scalar(select(func.count(Repository.id))) or 0)
    return {
        "status": "ok",
        "service": "gitscope-backend",
        "version": "1.0.0",
        "phase": 6,
        "database": db_path.name if db_path is not None else DATABASE_URL,
        "database_path": str(db_path) if db_path is not None else DATABASE_URL,
        "data_dir": str(DATA_DIR),
        "managed_repos_dir": str(MANAGED_REPOS_DIR),
        "repository_count": repo_count,
    }
