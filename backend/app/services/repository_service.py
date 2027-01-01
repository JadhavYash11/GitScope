"""Repository ingestion, analysis persistence, and overview aggregation service."""
from __future__ import annotations

from collections import defaultdict
from datetime import datetime, timezone
import json
import logging
from pathlib import Path
from typing import Any, Dict, List, Optional

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.analysis_engine.git_analyzer import (
    GitAnalysisError,
    RawRepositoryAnalysis,
    analyze_local_repository,
    validate_local_repository,
)
from app.config import MAX_COMMITS_DEFAULT
from app.models.entities import (
    Branch,
    Commit,
    Contributor,
    File,
    FileChange,
    Repository,
    Tag,
)
from app.schemas.repository import (
    ActivityBucket,
    BranchInfo,
    CommitInfo,
    ContributorInfo,
    DirectoryStat,
    LanguageStat,
    RepositoryOverview,
    RepositorySummary,
    TagInfo,
)


logger = logging.getLogger("gitscope.repositories")


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _source_path_exists(source_path: str) -> bool:
    try:
        return Path(source_path).is_dir()
    except OSError:
        return False


def serialize_repository(repo: Repository) -> RepositorySummary:
    """Serialize a Repository ORM entity with live filesystem availability status."""
    exists = _source_path_exists(repo.source_path)
    if not exists:
        logger.warning(
            "Registered repository id=%d (%s) path is missing on disk: %s "
            "(cached metadata and analysis are preserved).",
            repo.id,
            repo.name,
            repo.source_path,
        )
    summary = RepositorySummary.model_validate(repo)
    return summary.model_copy(update={"path_exists": exists})


def _compute_language_stats(files: List[File]) -> List[Dict[str, Any]]:
    lang_files: Dict[str, int] = defaultdict(int)
    lang_bytes: Dict[str, int] = defaultdict(int)
    total_bytes = 0
    for f in files:
        if not f.is_tracked:
            continue
        lang_files[f.language] += 1
        lang_bytes[f.language] += f.size_bytes
        total_bytes += f.size_bytes

    stats: List[Dict[str, Any]] = []
    for lang, count in sorted(lang_files.items(), key=lambda x: (-lang_bytes[x[0]], -x[1], x[0])):
        b = lang_bytes[lang]
        pct = round((b / total_bytes) * 100, 1) if total_bytes > 0 else round((count / max(len(files), 1)) * 100, 1)
        stats.append({"language": lang, "files": count, "bytes": b, "percentage": pct})
    return stats


def _persist_analysis(db: Session, repo: Repository, analysis: RawRepositoryAnalysis) -> Repository:
    """Replace Phase 1 Git entities for repo with freshly extracted deterministic data."""
    # Clear old Phase 1 rows cleanly (reproducible full refresh)
    db.execute(delete(FileChange).where(FileChange.repository_id == repo.id))
    db.execute(delete(Commit).where(Commit.repository_id == repo.id))
    db.execute(delete(Contributor).where(Contributor.repository_id == repo.id))
    db.execute(delete(Branch).where(Branch.repository_id == repo.id))
    db.execute(delete(Tag).where(Tag.repository_id == repo.id))
    db.execute(delete(File).where(File.repository_id == repo.id))
    db.flush()

    repo.default_branch = analysis.default_branch
    repo.head_commit_sha = analysis.head_commit_sha
    repo.progress = 55
    repo.progress_message = "Saving branches, tags, and tracked files"

    # Branches
    for rb in analysis.branches:
        db.add(
            Branch(
                repository_id=repo.id,
                name=rb.name,
                commit_sha=rb.commit_sha,
                is_default=rb.is_default,
                is_remote=rb.is_remote,
            )
        )

    # Tags
    for rt in analysis.tags:
        db.add(
            Tag(
                repository_id=repo.id,
                name=rt.name,
                commit_sha=rt.commit_sha,
                tagged_at=rt.tagged_at,
            )
        )

    # Tracked files (HEAD)
    file_by_path: Dict[str, File] = {}
    for rf in analysis.tracked_files:
        f_obj = File(
            repository_id=repo.id,
            path=rf.path,
            name=rf.name,
            directory=rf.directory,
            extension=rf.extension,
            language=rf.language,
            size_bytes=rf.size_bytes,
            is_tracked=True,
            commit_count=0,
            total_additions=0,
            total_deletions=0,
        )
        db.add(f_obj)
        file_by_path[rf.path] = f_obj
    db.flush()

    # Contributors aggregated deterministically by lowercase email
    contrib_agg: Dict[str, Dict[str, Any]] = {}
    for rc in analysis.commits:
        email = rc.author_email.lower()
        entry = contrib_agg.get(email)
        if entry is None:
            contrib_agg[email] = {
                "name": rc.author_name,
                "email": email,
                "commit_count": 0,
                "additions": 0,
                "deletions": 0,
                "first_commit_at": rc.committed_at,
                "last_commit_at": rc.committed_at,
            }
            entry = contrib_agg[email]
        entry["commit_count"] += 1
        entry["additions"] += sum(fc.additions for fc in rc.file_changes)
        entry["deletions"] += sum(fc.deletions for fc in rc.file_changes)
        if rc.committed_at < entry["first_commit_at"]:
            entry["first_commit_at"] = rc.committed_at
        if rc.committed_at > entry["last_commit_at"]:
            entry["last_commit_at"] = rc.committed_at
            entry["name"] = rc.author_name  # keep most recent display name

    contrib_by_email: Dict[str, Contributor] = {}
    for email, data in contrib_agg.items():
        c_obj = Contributor(
            repository_id=repo.id,
            name=data["name"],
            email=email,
            commit_count=data["commit_count"],
            additions=data["additions"],
            deletions=data["deletions"],
            first_commit_at=data["first_commit_at"],
            last_commit_at=data["last_commit_at"],
        )
        db.add(c_obj)
        contrib_by_email[email] = c_obj
    db.flush()

    repo.progress = 75
    repo.progress_message = "Saving commit history and file changes"

    total_additions = 0
    total_deletions = 0
    first_commit_at: Optional[datetime] = None
    last_commit_at: Optional[datetime] = None

    for rc in analysis.commits:
        c_adds = sum(fc.additions for fc in rc.file_changes)
        c_dels = sum(fc.deletions for fc in rc.file_changes)
        total_additions += c_adds
        total_deletions += c_dels

        if first_commit_at is None or rc.committed_at < first_commit_at:
            first_commit_at = rc.committed_at
        if last_commit_at is None or rc.committed_at > last_commit_at:
            last_commit_at = rc.committed_at

        author = contrib_by_email.get(rc.author_email.lower())
        commit_obj = Commit(
            repository_id=repo.id,
            sha=rc.sha,
            short_sha=rc.short_sha,
            author_id=author.id if author else None,
            author_name=rc.author_name,
            author_email=rc.author_email.lower(),
            subject=rc.subject,
            message=rc.message,
            authored_at=rc.authored_at,
            committed_at=rc.committed_at,
            parent_shas_json=json.dumps(rc.parent_shas),
            is_merge=rc.is_merge,
            files_changed_count=len(rc.file_changes),
            additions=c_adds,
            deletions=c_dels,
            refs_json=json.dumps(rc.refs),
        )
        db.add(commit_obj)
        db.flush()

        for fc in rc.file_changes:
            f_obj = file_by_path.get(fc.file_path)
            if f_obj is None:
                # Historical / deleted file still tracked for accurate history
                from app.analysis_engine.git_analyzer.analyzer import detect_language
                import os

                ext, lang = detect_language(fc.file_path)
                f_obj = File(
                    repository_id=repo.id,
                    path=fc.file_path,
                    name=os.path.basename(fc.file_path),
                    directory=os.path.dirname(fc.file_path),
                    extension=ext,
                    language=lang,
                    size_bytes=0,
                    is_tracked=False,
                    commit_count=0,
                    total_additions=0,
                    total_deletions=0,
                )
                db.add(f_obj)
                db.flush()
                file_by_path[fc.file_path] = f_obj

            f_obj.commit_count += 1
            f_obj.total_additions += fc.additions
            f_obj.total_deletions += fc.deletions
            if f_obj.last_modified_at is None or rc.committed_at > f_obj.last_modified_at:
                f_obj.last_modified_at = rc.committed_at
                f_obj.last_commit_sha = rc.sha

            db.add(
                FileChange(
                    repository_id=repo.id,
                    commit_id=commit_obj.id,
                    file_id=f_obj.id,
                    file_path=fc.file_path,
                    old_path=fc.old_path,
                    change_type=fc.change_type,
                    additions=fc.additions,
                    deletions=fc.deletions,
                    is_binary=fc.is_binary,
                )
            )

    tracked_files = [f for f in file_by_path.values() if f.is_tracked]
    lang_stats = _compute_language_stats(tracked_files)

    repo.total_commits = len(analysis.commits)
    repo.total_contributors = len(contrib_by_email)
    repo.total_files = len(tracked_files)
    repo.total_branches = len([b for b in analysis.branches if not b.is_remote])
    repo.total_tags = len(analysis.tags)
    repo.total_additions = total_additions
    repo.total_deletions = total_deletions
    repo.languages_json = json.dumps(lang_stats)
    repo.entry_points_json = json.dumps(analysis.entry_points)
    repo.first_commit_at = first_commit_at
    repo.last_commit_at = last_commit_at
    repo.progress = 90
    repo.progress_message = "Running static code analysis and coupling detection"
    db.commit()
    db.refresh(repo)

    # Phase 2: static source parsing, dependencies, entities, and change coupling
    from app.services.intelligence_service import run_and_persist_code_intelligence

    run_and_persist_code_intelligence(db, repo)

    repo.last_analyzed_at = _utcnow()
    repo.status = "ready"
    repo.progress = 100
    repo.progress_message = "Analysis complete"
    repo.error_message = None

    db.commit()
    db.refresh(repo)
    return repo


def import_local_repository(
    db: Session,
    raw_path: str,
    name: Optional[str] = None,
    max_commits: int = MAX_COMMITS_DEFAULT,
    owner_id: Optional[int] = None,
) -> Repository:
    """Validate, import, and analyze a local Git repository synchronously."""
    resolved_path = validate_local_repository(raw_path)
    source_path_str = str(resolved_path)

    existing = db.scalar(select(Repository).where(Repository.source_path == source_path_str))
    if existing is not None:
        if owner_id is not None and existing.owner_id is not None and existing.owner_id != owner_id:
            raise GitAnalysisError("This repository path is already imported by another user.")
        if owner_id is not None and existing.owner_id is None:
            existing.owner_id = owner_id
            db.commit()
        return refresh_repository_analysis(db, existing, max_commits=max_commits)

    display_name = (name or "").strip() or resolved_path.name
    repo = Repository(
        owner_id=owner_id,
        name=display_name,
        source_type="local",
        source_path=source_path_str,
        status="analyzing",
        progress=10,
        progress_message="Validating repository and reading Git history",
    )
    db.add(repo)
    db.commit()
    db.refresh(repo)

    try:
        analysis = analyze_local_repository(resolved_path, max_commits=max_commits)
        return _persist_analysis(db, repo, analysis)
    except GitAnalysisError as exc:
        repo.status = "error"
        repo.error_message = str(exc)
        repo.progress_message = "Analysis failed"
        db.commit()
        raise
    except Exception as exc:
        repo.status = "error"
        repo.error_message = f"Unexpected error during analysis: {exc}"
        repo.progress_message = "Analysis failed"
        db.commit()
        raise


def refresh_repository_analysis(
    db: Session,
    repo: Repository,
    max_commits: int = MAX_COMMITS_DEFAULT,
) -> Repository:
    """Re-run deterministic Git analysis on an already imported repository."""
    repo.status = "analyzing"
    repo.progress = 15
    repo.progress_message = "Re-scanning repository history"
    repo.error_message = None
    db.commit()

    try:
        resolved_path = validate_local_repository(repo.source_path)
        analysis = analyze_local_repository(resolved_path, max_commits=max_commits)
        return _persist_analysis(db, repo, analysis)
    except GitAnalysisError as exc:
        repo.status = "error"
        repo.error_message = str(exc)
        repo.progress_message = "Refresh failed"
        db.commit()
        raise
    except Exception as exc:
        repo.status = "error"
        repo.error_message = f"Unexpected error during refresh: {exc}"
        repo.progress_message = "Refresh failed"
        db.commit()
        raise


def serialize_commit(c: Commit) -> CommitInfo:
    return CommitInfo(
        id=c.id,
        sha=c.sha,
        short_sha=c.short_sha,
        author_id=c.author_id,
        author_name=c.author_name,
        author_email=c.author_email,
        subject=c.subject,
        message=c.message,
        authored_at=c.authored_at,
        committed_at=c.committed_at,
        parent_shas=json.loads(c.parent_shas_json or "[]"),
        is_merge=c.is_merge,
        files_changed_count=c.files_changed_count,
        additions=c.additions,
        deletions=c.deletions,
        refs=json.loads(c.refs_json or "[]"),
    )


def build_repository_overview(db: Session, repo: Repository) -> RepositoryOverview:
    """Build dashboard overview payload purely from persisted repository data."""
    languages_raw = json.loads(repo.languages_json or "[]")
    languages = [LanguageStat(**item) for item in languages_raw]
    entry_points = json.loads(repo.entry_points_json or "[]")

    branches = list(
        db.scalars(
            select(Branch)
            .where(Branch.repository_id == repo.id, Branch.is_remote.is_(False))
            .order_by(Branch.is_default.desc(), Branch.name.asc())
        )
    )
    tags = list(
        db.scalars(
            select(Tag)
            .where(Tag.repository_id == repo.id)
            .order_by(Tag.tagged_at.desc().nullslast(), Tag.name.asc())
            .limit(20)
        )
    )
    top_contributors = list(
        db.scalars(
            select(Contributor)
            .where(Contributor.repository_id == repo.id)
            .order_by(Contributor.commit_count.desc(), Contributor.name.asc())
            .limit(10)
        )
    )
    recent_commits = list(
        db.scalars(
            select(Commit)
            .where(Commit.repository_id == repo.id)
            .order_by(Commit.committed_at.desc())
            .limit(12)
        )
    )

    # Top directories by tracked file count & commit touches
    tracked_files = list(
        db.scalars(
            select(File).where(File.repository_id == repo.id, File.is_tracked.is_(True))
        )
    )
    dir_files: Dict[str, int] = defaultdict(int)
    dir_commits: Dict[str, int] = defaultdict(int)
    for f in tracked_files:
        top_dir = f.directory.split("/", 1)[0] if f.directory else "(root)"
        dir_files[top_dir] += 1
        dir_commits[top_dir] += f.commit_count

    top_directories = [
        DirectoryStat(directory=d, files=cnt, commits=dir_commits[d])
        for d, cnt in sorted(dir_files.items(), key=lambda x: (-dir_commits[x[0]], -x[1], x[0]))[:12]
    ]

    # Activity timeline grouped by YYYY-MM (or YYYY-MM-DD if repository spans < 60 days)
    all_commits = list(
        db.scalars(
            select(Commit)
            .where(Commit.repository_id == repo.id)
            .order_by(Commit.committed_at.asc())
        )
    )
    use_daily = False
    if len(all_commits) >= 2:
        span_days = (all_commits[-1].committed_at - all_commits[0].committed_at).days
        use_daily = span_days <= 60

    bucket_map: Dict[str, Dict[str, int]] = {}
    for c in all_commits:
        key = c.committed_at.strftime("%Y-%m-%d" if use_daily else "%Y-%m")
        if key not in bucket_map:
            bucket_map[key] = {"commits": 0, "additions": 0, "deletions": 0}
        bucket_map[key]["commits"] += 1
        bucket_map[key]["additions"] += c.additions
        bucket_map[key]["deletions"] += c.deletions

    activity_timeline = [
        ActivityBucket(date=k, commits=v["commits"], additions=v["additions"], deletions=v["deletions"])
        for k, v in sorted(bucket_map.items())
    ]

    # Deterministic health indicators (no fake scores — strictly derived from real data)
    merge_commits = sum(1 for c in all_commits if c.is_merge)
    has_readme = any(f.name.lower().startswith("readme") for f in tracked_files)
    has_tests = any(
        "test" in f.path.lower().split("/") or f.name.lower().startswith("test_")
        for f in tracked_files
    )
    health = {
        "has_readme": has_readme,
        "has_tests_directory": has_tests,
        "merge_commit_count": merge_commits,
        "merge_ratio": round((merge_commits / len(all_commits)) * 100, 1) if all_commits else 0.0,
        "avg_files_per_commit": round(
            sum(c.files_changed_count for c in all_commits) / len(all_commits), 2
        )
        if all_commits
        else 0.0,
        "timeline_granularity": "daily" if use_daily else "monthly",
        "single_contributor_warning": repo.total_contributors <= 1,
    }

    return RepositoryOverview(
        repository=serialize_repository(repo),
        languages=languages,
        entry_points=entry_points,
        top_directories=top_directories,
        branches=[BranchInfo.model_validate(b) for b in branches],
        tags=[TagInfo.model_validate(t) for t in tags],
        top_contributors=[ContributorInfo.model_validate(c) for c in top_contributors],
        recent_commits=[serialize_commit(c) for c in recent_commits],
        activity_timeline=activity_timeline,
        health=health,
    )
