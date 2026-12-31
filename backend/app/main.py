"""GitScope FastAPI application entry point."""
from __future__ import annotations

from contextlib import asynccontextmanager
from typing import AsyncIterator

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api import commits, contributors, files, graphs, intelligence, repositories
from app.config import CORS_ORIGINS, DEFAULT_DB_PATH
from app.database.session import init_db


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

app.include_router(repositories.router)
app.include_router(commits.router)
app.include_router(contributors.router)
app.include_router(files.router)
app.include_router(graphs.router)
app.include_router(intelligence.router)


@app.get("/api/health", tags=["system"])
def health_check() -> dict:
    return {
        "status": "ok",
        "service": "gitscope-backend",
        "version": "1.0.0",
        "phase": 6,
        "database": str(DEFAULT_DB_PATH.name),
    }
