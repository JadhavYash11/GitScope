"""Application configuration for GitScope backend."""
from pathlib import Path
import os

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = Path(os.environ.get("GITSCOPE_DATA_DIR", str(BASE_DIR / "data")))
MANAGED_REPOS_DIR = DATA_DIR / "repositories"
DEFAULT_DB_PATH = DATA_DIR / "gitscope.db"
DATABASE_URL = os.environ.get("GITSCOPE_DATABASE_URL", f"sqlite:///{DEFAULT_DB_PATH}")

CORS_ORIGINS = [
    origin.strip()
    for origin in os.environ.get(
        "GITSCOPE_CORS_ORIGINS",
        "http://localhost:3000,http://127.0.0.1:3000",
    ).split(",")
    if origin.strip()
]

# Analysis limits (safe defaults for 16 GB MacBook Air)
MAX_COMMITS_DEFAULT = int(os.environ.get("GITSCOPE_MAX_COMMITS", "5000"))
GRAPH_COMMIT_LIMIT_DEFAULT = 250
GRAPH_COMMIT_LIMIT_MAX = 1000

# Ensure data directories exist at startup
def ensure_directories() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    MANAGED_REPOS_DIR.mkdir(parents=True, exist_ok=True)
