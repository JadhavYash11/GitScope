"""Application configuration for GitScope backend."""
from __future__ import annotations

import os
from pathlib import Path
import secrets
import sys
from typing import Optional

BASE_DIR = Path(__file__).resolve().parent.parent
PROJECT_ROOT = BASE_DIR.parent
LEGACY_DATA_DIR = (BASE_DIR / "data").resolve()
LEGACY_DB_PATH = LEGACY_DATA_DIR / "gitscope.db"


def _load_dotenv_file(env_path: Path) -> None:
    """Load simple KEY=VALUE pairs from a .env file without overriding existing env vars."""
    if not env_path.is_file():
        return
    try:
        for raw_line in env_path.read_text(encoding="utf-8").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            key = key.strip()
            value = value.strip()
            if not key:
                continue
            if len(value) >= 2 and value[0] == value[-1] and value[0] in ("'", '"'):
                value = value[1:-1]
            os.environ.setdefault(key, value)
    except OSError:
        # Ignore unreadable .env files rather than failing startup.
        pass


# Load optional configuration files (backend/.env takes precedence over root .env;
# real environment variables always take highest precedence).
_load_dotenv_file(BASE_DIR / ".env")
_load_dotenv_file(PROJECT_ROOT / ".env")


def _default_data_dir() -> Path:
    """Return the OS-standard persistent user data directory outside the source clone."""
    if sys.platform == "darwin":
        return Path.home() / "Library" / "Application Support" / "GitScope"
    if os.name == "nt":
        local_app_data = os.environ.get("LOCALAPPDATA")
        base = Path(local_app_data) if local_app_data else Path.home() / "AppData" / "Local"
        return base / "GitScope"
    xdg_data_home = os.environ.get("XDG_DATA_HOME")
    base = Path(xdg_data_home) if xdg_data_home else Path.home() / ".local" / "share"
    return base / "gitscope"


_raw_data_dir = os.environ.get("GITSCOPE_DATA_DIR", "").strip()
_raw_database_url = os.environ.get("GITSCOPE_DATABASE_URL", "").strip()

DATA_DIR_IS_CUSTOM = bool(_raw_data_dir)
DATABASE_URL_IS_CUSTOM = bool(_raw_database_url)

DATA_DIR = (Path(_raw_data_dir).expanduser() if _raw_data_dir else _default_data_dir()).resolve()
MANAGED_REPOS_DIR = (DATA_DIR / "repositories").resolve()
DEFAULT_DB_PATH = (DATA_DIR / "gitscope.db").resolve()
DATABASE_URL = _raw_database_url or f"sqlite:///{DEFAULT_DB_PATH}"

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

# Authentication settings
AUTH_TOKEN_TTL_HOURS = int(os.environ.get("GITSCOPE_AUTH_TOKEN_TTL_HOURS", "24"))
ADMIN_USERNAME = os.environ.get("GITSCOPE_ADMIN_USERNAME", "admin").strip()
ADMIN_PASSWORD = os.environ.get("GITSCOPE_ADMIN_PASSWORD", "")


def get_auth_secret() -> str:
    """Return the JWT signing secret from env or a persistent local file in DATA_DIR."""
    env_secret = os.environ.get("GITSCOPE_AUTH_SECRET", "").strip()
    if env_secret:
        return env_secret
    ensure_directories()
    secret_path = DATA_DIR / ".auth_secret"
    if secret_path.is_file():
        existing = secret_path.read_text(encoding="utf-8").strip()
        if existing:
            return existing
    generated = secrets.token_urlsafe(48)
    secret_path.write_text(generated, encoding="utf-8")
    try:
        os.chmod(secret_path, 0o600)
    except OSError:
        pass
    return generated


def get_database_path() -> Optional[Path]:
    """Return the resolved filesystem path for file-backed SQLite URLs."""
    prefix = "sqlite:///"
    if DATABASE_URL.startswith(prefix) and not DATABASE_URL.startswith("sqlite:///:memory:"):
        raw = DATABASE_URL[len(prefix) :]
        if raw and raw != ":memory:":
            return Path(raw).expanduser().resolve()
    return None


# Ensure persistent data directories exist at startup
def ensure_directories() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    MANAGED_REPOS_DIR.mkdir(parents=True, exist_ok=True)
    db_path = get_database_path()
    if db_path is not None:
        db_path.parent.mkdir(parents=True, exist_ok=True)
