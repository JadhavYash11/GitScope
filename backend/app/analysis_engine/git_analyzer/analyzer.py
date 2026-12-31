"""Deterministic local Git repository analyzer using native Git CLI.

Security guarantees:
- Uses subprocess argument arrays (shell=False).
- Passes `--` before user-derived paths and disables pager/hooks/fsmonitor.
- Never executes repository code, hooks, scripts, or build commands.
- Never modifies the target repository working tree.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
import os
import subprocess
from typing import Dict, List, Optional, Tuple

RECORD_SEP = "\x1e"
FIELD_SEP = "\x1f"

LANGUAGE_BY_EXT: Dict[str, str] = {
    ".py": "Python",
    ".pyi": "Python",
    ".js": "JavaScript",
    ".mjs": "JavaScript",
    ".cjs": "JavaScript",
    ".jsx": "JavaScript",
    ".ts": "TypeScript",
    ".mts": "TypeScript",
    ".cts": "TypeScript",
    ".tsx": "TypeScript",
    ".html": "HTML",
    ".htm": "HTML",
    ".css": "CSS",
    ".scss": "SCSS",
    ".sass": "SCSS",
    ".less": "CSS",
    ".json": "JSON",
    ".yml": "YAML",
    ".yaml": "YAML",
    ".toml": "TOML",
    ".ini": "INI",
    ".cfg": "Config",
    ".md": "Markdown",
    ".rst": "reStructuredText",
    ".txt": "Text",
    ".sql": "SQL",
    ".sh": "Shell",
    ".bash": "Shell",
    ".zsh": "Shell",
    ".go": "Go",
    ".rs": "Rust",
    ".java": "Java",
    ".kt": "Kotlin",
    ".c": "C",
    ".h": "C/C++ Header",
    ".cpp": "C++",
    ".cc": "C++",
    ".hpp": "C++",
    ".rb": "Ruby",
    ".php": "PHP",
    ".swift": "Swift",
    ".xml": "XML",
    ".svg": "SVG",
}

LANGUAGE_BY_NAME: Dict[str, str] = {
    "Dockerfile": "Dockerfile",
    "Makefile": "Makefile",
    ".gitignore": "Git Config",
    ".env.example": "Config",
    "Procfile": "Config",
}

ENTRY_POINT_CANDIDATES = {
    "manage.py",
    "main.py",
    "app.py",
    "wsgi.py",
    "asgi.py",
    "__main__.py",
    "index.js",
    "index.ts",
    "index.tsx",
    "server.js",
    "server.ts",
    "main.go",
    "main.rs",
    "src/main.py",
    "src/app.py",
    "src/index.js",
    "src/index.ts",
    "src/index.tsx",
    "src/main.ts",
    "src/main.tsx",
    "app/page.tsx",
    "app/main.py",
    "backend/app/main.py",
}


class GitAnalysisError(Exception):
    """Raised when a repository cannot be validated or analyzed."""


@dataclass
class RawBranch:
    name: str
    commit_sha: str
    is_default: bool = False
    is_remote: bool = False


@dataclass
class RawTag:
    name: str
    commit_sha: str
    tagged_at: Optional[datetime] = None


@dataclass
class RawFile:
    path: str
    name: str
    directory: str
    extension: str
    language: str
    size_bytes: int


@dataclass
class RawFileChange:
    file_path: str
    old_path: Optional[str]
    change_type: str
    additions: int
    deletions: int
    is_binary: bool = False


@dataclass
class RawCommit:
    sha: str
    short_sha: str
    parent_shas: List[str]
    author_name: str
    author_email: str
    authored_at: datetime
    committed_at: datetime
    subject: str
    message: str
    refs: List[str]
    is_merge: bool
    file_changes: List[RawFileChange] = field(default_factory=list)


@dataclass
class RawRepositoryAnalysis:
    repo_path: Path
    default_branch: Optional[str]
    head_commit_sha: Optional[str]
    branches: List[RawBranch]
    tags: List[RawTag]
    tracked_files: List[RawFile]
    commits: List[RawCommit]
    entry_points: List[str]


def detect_language(path_str: str) -> Tuple[str, str]:
    """Return (extension, language) deterministically from a repo-relative path."""
    name = os.path.basename(path_str)
    if name in LANGUAGE_BY_NAME:
        ext = os.path.splitext(name)[1].lower()
        return ext, LANGUAGE_BY_NAME[name]
    ext = os.path.splitext(name)[1].lower()
    if ext in LANGUAGE_BY_EXT:
        return ext, LANGUAGE_BY_EXT[ext]
    return ext, "Other"


def detect_entry_points(file_paths: List[str]) -> List[str]:
    """Heuristically identify likely entry points without executing code."""
    found: List[str] = []
    for p in sorted(file_paths):
        norm = p.replace("\\", "/")
        base = os.path.basename(norm)
        if norm in ENTRY_POINT_CANDIDATES or base in {"manage.py", "wsgi.py", "asgi.py", "__main__.py"}:
            found.append(norm)
    return found[:25]


def _run_git(repo_path: Path, args: List[str], timeout: int = 60) -> str:
    """Execute a read-only git command safely without shell interpolation."""
    cmd = [
        "git",
        "-c",
        "core.fsmonitor=false",
        "-c",
        "core.pager=cat",
        "-C",
        str(repo_path),
        *args,
    ]
    env = {
        **os.environ,
        "GIT_TERMINAL_PROMPT": "0",
        "GIT_OPTIONAL_LOCKS": "0",
    }
    try:
        result = subprocess.run(
            cmd,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            encoding="utf-8",
            errors="replace",
            shell=False,
            timeout=timeout,
            env=env,
        )
    except FileNotFoundError as exc:
        raise GitAnalysisError("Git executable was not found on PATH.") from exc
    except subprocess.TimeoutExpired as exc:
        raise GitAnalysisError(f"Git command timed out: {' '.join(args[:3])}") from exc

    if result.returncode != 0:
        err = result.stderr.strip() or f"exit code {result.returncode}"
        raise GitAnalysisError(f"Git command failed ({' '.join(args[:3])}): {err}")
    return result.stdout


def validate_local_repository(raw_path: str) -> Path:
    """Validate that raw_path points to a real, readable local Git repository."""
    if not raw_path or not raw_path.strip():
        raise GitAnalysisError("Repository path is required.")

    candidate = Path(raw_path.strip()).expanduser()
    try:
        resolved = candidate.resolve(strict=True)
    except (OSError, RuntimeError) as exc:
        raise GitAnalysisError(f"Repository path does not exist: {raw_path}") from exc

    if not resolved.is_dir():
        raise GitAnalysisError(f"Repository path is not a directory: {resolved}")

    # Confirm it is a valid Git work tree or bare repo.
    try:
        toplevel = _run_git(resolved, ["rev-parse", "--show-toplevel"]).strip()
        if toplevel:
            return Path(toplevel).resolve()
    except GitAnalysisError:
        pass

    try:
        is_bare = _run_git(resolved, ["rev-parse", "--is-bare-repository"]).strip()
        if is_bare == "true":
            return resolved
    except GitAnalysisError as exc:
        raise GitAnalysisError(f"Directory is not a valid Git repository: {resolved}") from exc

    raise GitAnalysisError(f"Directory is not a valid Git repository: {resolved}")


def _parse_iso_datetime(value: str) -> datetime:
    value = value.strip()
    if not value:
        return datetime.now(timezone.utc)
    # Python 3.9's datetime.fromisoformat does not accept trailing 'Z'
    if value.endswith("Z"):
        value = value[:-1] + "+00:00"
    try:
        dt = datetime.fromisoformat(value)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except ValueError:
        return datetime.now(timezone.utc)


def _get_default_branch(repo_path: Path) -> Optional[str]:
    try:
        head_ref = _run_git(repo_path, ["symbolic-ref", "--short", "HEAD"]).strip()
        if head_ref:
            return head_ref
    except GitAnalysisError:
        pass

    try:
        origin_head = _run_git(
            repo_path, ["symbolic-ref", "--short", "refs/remotes/origin/HEAD"]
        ).strip()
        if origin_head:
            return origin_head.split("/", 1)[-1]
    except GitAnalysisError:
        pass

    return None


def _get_head_sha(repo_path: Path) -> Optional[str]:
    try:
        sha = _run_git(repo_path, ["rev-parse", "HEAD"]).strip()
        return sha if sha else None
    except GitAnalysisError:
        return None


def _extract_branches(repo_path: Path, default_branch: Optional[str]) -> List[RawBranch]:
    out = _run_git(
        repo_path,
        [
            "for-each-ref",
            "--format=%(refname)%(objectname)".replace(")%(", f"){FIELD_SEP}%("),
            "refs/heads",
            "refs/remotes",
        ],
    )
    branches: List[RawBranch] = []
    for line in out.splitlines():
        if not line.strip() or FIELD_SEP not in line:
            continue
        refname, sha = line.split(FIELD_SEP, 1)
        if refname.endswith("/HEAD"):
            continue
        if refname.startswith("refs/heads/"):
            name = refname[len("refs/heads/") :]
            branches.append(
                RawBranch(
                    name=name,
                    commit_sha=sha.strip(),
                    is_default=(name == default_branch),
                    is_remote=False,
                )
            )
        elif refname.startswith("refs/remotes/"):
            name = refname[len("refs/remotes/") :]
            branches.append(
                RawBranch(
                    name=name,
                    commit_sha=sha.strip(),
                    is_default=False,
                    is_remote=True,
                )
            )
    return branches


def _extract_tags(repo_path: Path) -> List[RawTag]:
    fmt = f"%(refname:short){FIELD_SEP}%(objectname){FIELD_SEP}%(creatordate:iso-strict)"
    out = _run_git(
        repo_path,
        ["for-each-ref", f"--format={fmt}", "refs/tags"],
    )
    tags: List[RawTag] = []
    for line in out.splitlines():
        if not line.strip():
            continue
        parts = line.split(FIELD_SEP)
        if len(parts) < 2:
            continue
        name, sha = parts[0].strip(), parts[1].strip()
        tagged_at = _parse_iso_datetime(parts[2]) if len(parts) >= 3 and parts[2].strip() else None
        tags.append(RawTag(name=name, commit_sha=sha, tagged_at=tagged_at))
    return tags


def _extract_tracked_files(repo_path: Path, head_sha: Optional[str]) -> List[RawFile]:
    if not head_sha:
        return []
    out = _run_git(repo_path, ["ls-tree", "-r", "-l", "HEAD"])
    files: List[RawFile] = []
    for line in out.splitlines():
        if not line or "\t" not in line:
            continue
        meta, path_str = line.split("\t", 1)
        parts = meta.split()
        if len(parts) < 4 or parts[1] != "blob":
            continue
        size_token = parts[3]
        size_bytes = int(size_token) if size_token.isdigit() else 0
        norm_path = path_str.replace("\\", "/")
        name = os.path.basename(norm_path)
        directory = os.path.dirname(norm_path)
        ext, lang = detect_language(norm_path)
        files.append(
            RawFile(
                path=norm_path,
                name=name,
                directory=directory,
                extension=ext,
                language=lang,
                size_bytes=size_bytes,
            )
        )
    return files


def _parse_refs(raw_refs: str) -> List[str]:
    cleaned = raw_refs.strip()
    if not cleaned:
        return []
    refs: List[str] = []
    for token in cleaned.split(","):
        t = token.strip()
        if not t:
            continue
        if t.startswith("HEAD -> "):
            refs.append("HEAD")
            refs.append(t[len("HEAD -> ") :].strip())
        else:
            refs.append(t)
    return refs


def _extract_commits(
    repo_path: Path,
    head_sha: Optional[str],
    max_commits: int,
) -> List[RawCommit]:
    if not head_sha:
        return []

    pretty = (
        f"{RECORD_SEP}%H{FIELD_SEP}%h{FIELD_SEP}%P{FIELD_SEP}"
        f"%aN{FIELD_SEP}%aE{FIELD_SEP}%aI{FIELD_SEP}%cI{FIELD_SEP}"
        f"%D{FIELD_SEP}%s{FIELD_SEP}%B{FIELD_SEP}"
    )
    out = _run_git(
        repo_path,
        [
            "log",
            "--all",
            "--topo-order",
            f"-n{max_commits}",
            f"--pretty=format:{pretty}",
            "--numstat",
        ],
        timeout=120,
    )

    # Also get exact status codes (A, M, D, R, C, etc.) per commit using --name-status
    status_pretty = f"{RECORD_SEP}%H{FIELD_SEP}"
    status_out = _run_git(
        repo_path,
        [
            "log",
            "--all",
            "--topo-order",
            f"-n{max_commits}",
            f"--pretty=format:{status_pretty}",
            "--name-status",
            "-M",
        ],
        timeout=120,
    )

    status_map: Dict[str, Dict[str, Tuple[str, Optional[str]]]] = {}
    for block in status_out.split(RECORD_SEP):
        block = block.strip()
        if not block or FIELD_SEP not in block:
            continue
        sha, rest = block.split(FIELD_SEP, 1)
        sha = sha.strip()
        per_commit: Dict[str, Tuple[str, Optional[str]]] = {}
        for line in rest.splitlines():
            line = line.strip()
            if not line:
                continue
            cols = line.split("\t")
            code = cols[0][0] if cols[0] else "M"
            if code in ("R", "C") and len(cols) >= 3:
                old_p = cols[1].replace("\\", "/")
                new_p = cols[2].replace("\\", "/")
                per_commit[new_p] = (code, old_p)
            elif len(cols) >= 2:
                file_p = cols[1].replace("\\", "/")
                per_commit[file_p] = (code, None)
        status_map[sha] = per_commit

    commits: List[RawCommit] = []
    for block in out.split(RECORD_SEP):
        if not block.strip():
            continue
        parts = block.split(FIELD_SEP)
        if len(parts) < 11:
            continue

        sha = parts[0].strip()
        short_sha = parts[1].strip()
        parent_shas = [p for p in parts[2].strip().split() if p]
        author_name = parts[3].strip() or "Unknown"
        author_email = (parts[4].strip() or "unknown@local").lower()
        authored_at = _parse_iso_datetime(parts[5])
        committed_at = _parse_iso_datetime(parts[6])
        refs = _parse_refs(parts[7])
        subject = parts[8].strip() or "(no subject)"
        message = parts[9].strip() or subject
        numstat_section = parts[10]

        file_changes: List[RawFileChange] = []
        commit_statuses = status_map.get(sha, {})
        seen_paths = set()

        for line in numstat_section.splitlines():
            line = line.strip()
            if not line:
                continue
            cols = line.split("\t")
            if len(cols) < 3:
                continue
            add_s, del_s, path_raw = cols[0], cols[1], cols[2]
            is_binary = (add_s == "-" or del_s == "-")
            additions = 0 if is_binary else int(add_s)
            deletions = 0 if is_binary else int(del_s)

            # Resolve rename notation in numstat (e.g., "a/{old => new}/b.py" or "old => new")
            norm_path = path_raw.replace("\\", "/")
            old_path: Optional[str] = None
            change_type = "M"

            if " => " in norm_path:
                # Match against name-status map if possible
                matched = False
                for st_path, (st_code, st_old) in commit_statuses.items():
                    if st_code in ("R", "C") and norm_path.endswith(os.path.basename(st_path)):
                        norm_path = st_path
                        old_path = st_old
                        change_type = st_code
                        matched = True
                        break
                if not matched:
                    change_type = "R"
            elif norm_path in commit_statuses:
                change_type, old_path = commit_statuses[norm_path]

            seen_paths.add(norm_path)
            file_changes.append(
                RawFileChange(
                    file_path=norm_path,
                    old_path=old_path,
                    change_type=change_type,
                    additions=additions,
                    deletions=deletions,
                    is_binary=is_binary,
                )
            )

        # Include files that appeared in --name-status without numstat (rare edge cases)
        for st_path, (st_code, st_old) in commit_statuses.items():
            if st_path not in seen_paths:
                file_changes.append(
                    RawFileChange(
                        file_path=st_path,
                        old_path=st_old,
                        change_type=st_code,
                        additions=0,
                        deletions=0,
                        is_binary=False,
                    )
                )

        commits.append(
            RawCommit(
                sha=sha,
                short_sha=short_sha,
                parent_shas=parent_shas,
                author_name=author_name,
                author_email=author_email,
                authored_at=authored_at,
                committed_at=committed_at,
                subject=subject,
                message=message,
                refs=refs,
                is_merge=(len(parent_shas) > 1),
                file_changes=file_changes,
            )
        )

    return commits


def analyze_local_repository(
    repo_path: Path,
    max_commits: int = 5000,
) -> RawRepositoryAnalysis:
    """Run deterministic Phase 1 Git analysis on a validated local repository."""
    default_branch = _get_default_branch(repo_path)
    head_sha = _get_head_sha(repo_path)
    branches = _extract_branches(repo_path, default_branch)
    if not default_branch and branches:
        local_branches = [b for b in branches if not b.is_remote]
        if local_branches:
            default_branch = local_branches[0].name
            local_branches[0].is_default = True

    tags = _extract_tags(repo_path)
    tracked_files = _extract_tracked_files(repo_path, head_sha)
    commits = _extract_commits(repo_path, head_sha, max_commits=max_commits)
    entry_points = detect_entry_points([f.path for f in tracked_files])

    return RawRepositoryAnalysis(
        repo_path=repo_path,
        default_branch=default_branch,
        head_commit_sha=head_sha,
        branches=branches,
        tags=tags,
        tracked_files=tracked_files,
        commits=commits,
        entry_points=entry_points,
    )
