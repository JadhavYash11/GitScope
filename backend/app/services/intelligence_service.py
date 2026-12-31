"""Persistence and query service for Phase 2–5 code intelligence, evolution, learning, and analytics."""
from __future__ import annotations

from collections import defaultdict
import json
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.analysis_engine.coupling_analyzer import compute_change_coupling
from app.analysis_engine.dependency_analyzer import SnapshotAnalysisResult, analyze_snapshot
from app.analysis_engine.evolution_analyzer import compare_snapshots
from app.analysis_engine.git_analyzer.analyzer import GitAnalysisError, _run_git
from app.analysis_engine.impact_analyzer import compute_file_impact
from app.analysis_engine.learning_engine import build_learning_path
from app.models.entities import (
    CodeEntity,
    Commit,
    Contributor,
    File,
    FileChange,
    LearningProgress,
    Relationship,
    Repository,
    Snapshot,
)
from app.schemas.repository import GraphEdge, GraphNode, GraphResponse


def run_and_persist_code_intelligence(db: Session, repo: Repository) -> Dict[str, Any]:
    """Run Phase 2 static analysis (HEAD) + historical change coupling and persist to SQLite."""
    repo_path = Path(repo.source_path)

    # Clear previous Phase 2 derived rows
    db.execute(delete(CodeEntity).where(CodeEntity.repository_id == repo.id))
    db.execute(delete(Relationship).where(Relationship.repository_id == repo.id))
    db.flush()

    tracked_files = list(
        db.scalars(select(File).where(File.repository_id == repo.id, File.is_tracked.is_(True)))
    )
    file_by_path = {f.path: f for f in tracked_files}
    tracked_paths = set(file_by_path.keys())

    # 1. Static source parsing & dependency graph at HEAD (read-only via Git objects)
    static_dep_count = 0
    entity_count = 0
    snap_metrics_map: Dict[str, Dict[str, Any]] = {}
    head_snap: Optional[SnapshotAnalysisResult] = None

    if repo.head_commit_sha:
        head_snap = analyze_snapshot(repo_path, ref=repo.head_commit_sha)
        # Cache HEAD snapshot metrics
        existing_snap = db.scalar(
            select(Snapshot).where(
                Snapshot.repository_id == repo.id,
                Snapshot.commit_sha == head_snap.commit_sha,
            )
        )
        for p, fm in head_snap.file_metrics.items():
            snap_metrics_map[p] = {
                "supported": fm.supported,
                "lines_of_code": fm.lines_of_code,
                "blank_lines": fm.blank_lines,
                "comment_lines": fm.comment_lines,
                "cyclomatic_complexity": fm.cyclomatic_complexity,
                "function_count": fm.function_count,
                "class_count": fm.class_count,
                "parse_error": fm.parse_error,
            }
            f_obj = file_by_path.get(p)
            if f_obj is None:
                continue
            for ent in fm.entities:
                db.add(
                    CodeEntity(
                        repository_id=repo.id,
                        file_id=f_obj.id,
                        entity_type=ent.entity_type,
                        name=ent.name,
                        qualified_name=ent.qualified_name,
                        start_line=ent.start_line,
                        end_line=ent.end_line,
                        complexity=float(ent.complexity),
                    )
                )
                entity_count += 1

        meta_json = json.dumps(
            {
                "total_loc": head_snap.total_loc,
                "total_complexity": head_snap.total_complexity,
                "total_functions": head_snap.total_functions,
                "total_classes": head_snap.total_classes,
                "parsed_files_count": head_snap.parsed_files_count,
                "unsupported_files_count": head_snap.unsupported_files_count,
                "files": snap_metrics_map,
            }
        )
        if existing_snap is None:
            db.add(
                Snapshot(
                    repository_id=repo.id,
                    commit_sha=head_snap.commit_sha,
                    label=repo.default_branch or "HEAD",
                    analysis_status="ready",
                    metrics_json=meta_json,
                )
            )
        else:
            existing_snap.analysis_status = "ready"
            existing_snap.metrics_json = meta_json

        # Deduplicate static dependency edges by (source, target) while preserving evidence lines
        grouped_deps: Dict[Tuple[str, str], List[Dict[str, Any]]] = defaultdict(list)
        for dep in head_snap.dependencies:
            grouped_deps[(dep.source_path, dep.target_path)].append(
                {
                    "line": dep.line,
                    "kind": dep.kind,
                    "raw_module": dep.raw_module,
                    "imported_names": dep.imported_names,
                }
            )
        for (src, tgt), ev_list in grouped_deps.items():
            db.add(
                Relationship(
                    repository_id=repo.id,
                    relationship_type="static_dependency",
                    evidence_kind="confirmed",
                    source_path=src,
                    target_path=tgt,
                    weight=float(len(ev_list)),
                    evidence_json=json.dumps({"imports": ev_list[:10]}),
                )
            )
            static_dep_count += 1

    # 2. Historical change coupling (purely statistical from Git commit history)
    commit_rows = db.execute(
        select(Commit.id, Commit.sha).where(Commit.repository_id == repo.id).order_by(Commit.committed_at.desc())
    ).all()
    commit_sha_by_id = {cid: sha for cid, sha in commit_rows}
    fc_rows = db.execute(
        select(FileChange.commit_id, FileChange.file_path).where(FileChange.repository_id == repo.id)
    ).all()
    grouped_fc: Dict[str, List[str]] = defaultdict(list)
    for cid, fpath in fc_rows:
        sha = commit_sha_by_id.get(cid)
        if sha:
            grouped_fc[sha].append(fpath)

    coupling_pairs = compute_change_coupling(
        commit_files=list(grouped_fc.items()),
        tracked_paths=tracked_paths,
        min_shared=2,
    )
    for cp in coupling_pairs[:500]:
        db.add(
            Relationship(
                repository_id=repo.id,
                relationship_type="change_coupling",
                evidence_kind="inferred_statistical",
                source_path=cp.source_path,
                target_path=cp.target_path,
                weight=cp.coupling_ratio,
                evidence_json=json.dumps(
                    {
                        "shared_commits": cp.shared_commits,
                        "source_commits": cp.source_commits,
                        "target_commits": cp.target_commits,
                        "confidence_a_to_b": cp.confidence_a_to_b,
                        "confidence_b_to_a": cp.confidence_b_to_a,
                        "commit_shas": cp.commit_shas,
                    }
                ),
            )
        )

    db.commit()
    return {
        "static_dependencies": static_dep_count,
        "change_coupling_pairs": min(len(coupling_pairs), 500),
        "code_entities": entity_count,
    }


def _get_head_metrics(db: Session, repo: Repository) -> Dict[str, Any]:
    if not repo.head_commit_sha:
        return {}
    snap = db.scalar(
        select(Snapshot).where(
            Snapshot.repository_id == repo.id,
            Snapshot.commit_sha == repo.head_commit_sha,
        )
    )
    if not snap or not snap.metrics_json:
        return {}
    try:
        return json.loads(snap.metrics_json)
    except json.JSONDecodeError:
        return {}


def get_full_file_intelligence(db: Session, repo: Repository, file_obj: File) -> Dict[str, Any]:
    """Unified Differentiator 1 payload: history, contributors, static deps, coupling, symbols, complexity, impact."""
    # File commit history
    rows = db.execute(
        select(FileChange, Commit)
        .join(Commit, FileChange.commit_id == Commit.id)
        .where(FileChange.repository_id == repo.id, FileChange.file_id == file_obj.id)
        .order_by(Commit.committed_at.desc())
        .limit(200)
    ).all()

    history = [
        {
            "commit_id": commit.id,
            "sha": commit.sha,
            "short_sha": commit.short_sha,
            "author_name": commit.author_name,
            "author_email": commit.author_email,
            "subject": commit.subject,
            "committed_at": commit.committed_at.isoformat(),
            "change_type": fc.change_type,
            "additions": fc.additions,
            "deletions": fc.deletions,
            "old_path": fc.old_path,
            "is_binary": fc.is_binary,
        }
        for fc, commit in rows
    ]

    contrib_map: Dict[str, Dict[str, Any]] = defaultdict(
        lambda: {"name": "", "email": "", "commits": 0, "additions": 0, "deletions": 0}
    )
    for h in history:
        e = contrib_map[h["author_email"]]
        if not e["name"]:
            e["name"] = h["author_name"]
        e["email"] = h["author_email"]
        e["commits"] += 1
        e["additions"] += h["additions"]
        e["deletions"] += h["deletions"]
    contributors = sorted(contrib_map.values(), key=lambda x: (-x["commits"], x["name"]))

    # Static dependencies (confirmed)
    dep_rows = list(
        db.scalars(
            select(Relationship).where(
                Relationship.repository_id == repo.id,
                Relationship.relationship_type == "static_dependency",
            )
        )
    )
    static_deps = [
        {
            "source_path": r.source_path,
            "target_path": r.target_path,
            "weight": r.weight,
            "evidence_kind": r.evidence_kind,
            "evidence": json.loads(r.evidence_json or "{}"),
        }
        for r in dep_rows
    ]
    outgoing = [d for d in static_deps if d["source_path"] == file_obj.path]
    incoming = [d for d in static_deps if d["target_path"] == file_obj.path]

    # Co-change coupling (statistical)
    cpl_rows = list(
        db.scalars(
            select(Relationship).where(
                Relationship.repository_id == repo.id,
                Relationship.relationship_type == "change_coupling",
            )
        )
    )
    coupling_all = [
        {
            "source_path": r.source_path,
            "target_path": r.target_path,
            "weight": r.weight,
            "evidence_kind": r.evidence_kind,
            "evidence": json.loads(r.evidence_json or "{}"),
        }
        for r in cpl_rows
    ]
    coupling_for_file = []
    for c in coupling_all:
        if c["source_path"] == file_obj.path:
            other = c["target_path"]
        elif c["target_path"] == file_obj.path:
            other = c["source_path"]
        else:
            continue
        coupling_for_file.append(
            {
                "path": other,
                "coupling_ratio": c["weight"],
                "evidence_kind": c["evidence_kind"],
                **c["evidence"],
            }
        )
    coupling_for_file.sort(key=lambda x: (-x.get("shared_commits", 0), -x["coupling_ratio"]))

    # Entities (functions, classes, methods)
    entities = [
        {
            "id": e.id,
            "entity_type": e.entity_type,
            "name": e.name,
            "qualified_name": e.qualified_name,
            "start_line": e.start_line,
            "end_line": e.end_line,
            "complexity": int(e.complexity or 1),
        }
        for e in db.scalars(
            select(CodeEntity)
            .where(CodeEntity.repository_id == repo.id, CodeEntity.file_id == file_obj.id)
            .order_by(CodeEntity.start_line.asc().nullslast())
        )
    ]

    # Complexity metrics
    head_meta = _get_head_metrics(db, repo)
    file_metrics = head_meta.get("files", {}).get(file_obj.path, {})

    # Same directory peers for impact explorer
    same_dir_files = list(
        db.scalars(
            select(File.path).where(
                File.repository_id == repo.id,
                File.is_tracked.is_(True),
                File.directory == file_obj.directory,
            )
        )
    )
    impact = compute_file_impact(
        file_path=file_obj.path,
        static_deps=static_deps,
        coupling_rels=coupling_all,
        same_dir_files=same_dir_files,
    )

    return {
        "file": {
            "id": file_obj.id,
            "path": file_obj.path,
            "name": file_obj.name,
            "directory": file_obj.directory,
            "extension": file_obj.extension,
            "language": file_obj.language,
            "size_bytes": file_obj.size_bytes,
            "is_tracked": file_obj.is_tracked,
            "commit_count": file_obj.commit_count,
            "total_additions": file_obj.total_additions,
            "total_deletions": file_obj.total_deletions,
            "last_modified_at": file_obj.last_modified_at.isoformat() if file_obj.last_modified_at else None,
            "last_commit_sha": file_obj.last_commit_sha,
        },
        "history": history,
        "contributors": contributors,
        "static_dependencies": {
            "imports": outgoing,
            "imported_by": incoming,
            "evidence_kind": "confirmed",
        },
        "change_coupling": {
            "items": coupling_for_file,
            "evidence_kind": "inferred_statistical",
            "note": "Co-change indicates files historically modified together, NOT static imports.",
        },
        "entities": entities,
        "complexity": {
            "supported": bool(file_metrics.get("supported", False)),
            "lines_of_code": file_metrics.get("lines_of_code", 0),
            "blank_lines": file_metrics.get("blank_lines", 0),
            "comment_lines": file_metrics.get("comment_lines", 0),
            "cyclomatic_complexity": file_metrics.get("cyclomatic_complexity", 0),
            "function_count": file_metrics.get("function_count", 0),
            "class_count": file_metrics.get("class_count", 0),
            "change_frequency": file_obj.commit_count,
            "churn": file_obj.total_additions + file_obj.total_deletions,
            "parse_error": file_metrics.get("parse_error"),
        },
        "impact": impact,
        "phase_status": {
            "file_history": "available",
            "contributors": "available",
            "static_dependencies": "available",
            "change_coupling": "available",
            "functions_and_classes": "available",
            "complexity": "available",
            "change_impact": "available",
        },
    }


def build_relationship_graph(
    db: Session,
    repo: Repository,
    graph_type: str,
    limit: int = 120,
) -> GraphResponse:
    """Build real Cytoscape graphs for Phase 2 & 5 views."""
    if graph_type == "static-dependencies":
        rels = list(
            db.scalars(
                select(Relationship)
                .where(
                    Relationship.repository_id == repo.id,
                    Relationship.relationship_type == "static_dependency",
                )
                .limit(limit * 2)
            )
        )
        node_ids = sorted({r.source_path for r in rels} | {r.target_path for r in rels})
        nodes = [
            GraphNode(
                id=p,
                label=p.rsplit("/", 1)[-1],
                data={
                    "path": p,
                    "directory": p.rsplit("/", 1)[0] if "/" in p else "(root)",
                    "kind": "file",
                    "evidence_kind": "confirmed",
                },
            )
            for p in node_ids
        ]
        edges = [
            GraphEdge(
                id=f"dep-{r.id}",
                source=r.source_path,
                target=r.target_path,
                data={
                    "weight": r.weight,
                    "evidence_kind": "confirmed",
                    "label": f"{int(r.weight)} import" if r.weight == 1 else f"{int(r.weight)} imports",
                    "evidence": json.loads(r.evidence_json or "{}"),
                },
            )
            for r in rels
        ]
        return GraphResponse(
            graph_type=graph_type,
            repository_id=repo.id,
            nodes=nodes,
            edges=edges,
            meta={
                "total_nodes": len(nodes),
                "total_edges": len(edges),
                "evidence_note": "Confirmed static import/require relationships parsed from source code.",
            },
        )

    if graph_type == "change-coupling":
        rels = list(
            db.scalars(
                select(Relationship)
                .where(
                    Relationship.repository_id == repo.id,
                    Relationship.relationship_type == "change_coupling",
                )
                .order_by(Relationship.weight.desc())
                .limit(limit)
            )
        )
        node_ids = sorted({r.source_path for r in rels} | {r.target_path for r in rels})
        nodes = [
            GraphNode(
                id=p,
                label=p.rsplit("/", 1)[-1],
                data={
                    "path": p,
                    "directory": p.rsplit("/", 1)[0] if "/" in p else "(root)",
                    "kind": "file",
                    "evidence_kind": "inferred_statistical",
                },
            )
            for p in node_ids
        ]
        edges = [
            GraphEdge(
                id=f"cpl-{r.id}",
                source=r.source_path,
                target=r.target_path,
                data={
                    "weight": r.weight,
                    "evidence_kind": "inferred_statistical",
                    "evidence": json.loads(r.evidence_json or "{}"),
                    "label": f"{round(r.weight * 100)}%",
                },
            )
            for r in rels
        ]
        return GraphResponse(
            graph_type=graph_type,
            repository_id=repo.id,
            nodes=nodes,
            edges=edges,
            meta={
                "total_nodes": len(nodes),
                "total_edges": len(edges),
                "evidence_note": "Statistical historical co-change coupling. Does NOT imply static imports.",
            },
        )

    if graph_type == "module-dependencies":
        rels = list(
            db.scalars(
                select(Relationship).where(
                    Relationship.repository_id == repo.id,
                    Relationship.relationship_type == "static_dependency",
                )
            )
        )
        mod_edges: Dict[Tuple[str, str], int] = defaultdict(int)
        for r in rels:
            ms = r.source_path.rsplit("/", 1)[0] if "/" in r.source_path else "(root)"
            mt = r.target_path.rsplit("/", 1)[0] if "/" in r.target_path else "(root)"
            if ms != mt:
                mod_edges[(ms, mt)] += 1
        mods = sorted({a for a, _ in mod_edges} | {b for _, b in mod_edges})
        nodes = [
            GraphNode(id=m, label=m, data={"path": m, "kind": "module", "evidence_kind": "confirmed"})
            for m in mods
        ]
        edges = [
            GraphEdge(
                id=f"mod-{a}->{b}",
                source=a,
                target=b,
                data={"weight": w, "label": f"{w} links", "evidence_kind": "confirmed"},
            )
            for (a, b), w in sorted(mod_edges.items())
        ]
        return GraphResponse(
            graph_type=graph_type,
            repository_id=repo.id,
            nodes=nodes,
            edges=edges,
            meta={
                "total_nodes": len(nodes),
                "total_edges": len(edges),
                "evidence_note": "Aggregated directory-to-directory confirmed static imports.",
            },
        )

    if graph_type == "contributor-network":
        # Connect contributors who touched the same top-level files
        rows = db.execute(
            select(Commit.author_email, Commit.author_name, FileChange.file_path)
            .join(FileChange, FileChange.commit_id == Commit.id)
            .where(Commit.repository_id == repo.id)
        ).all()
        file_authors: Dict[str, set] = defaultdict(set)
        author_names: Dict[str, str] = {}
        author_commits: Dict[str, int] = defaultdict(int)
        for c in db.scalars(select(Contributor).where(Contributor.repository_id == repo.id)):
            author_names[c.email] = c.name
            author_commits[c.email] = c.commit_count
        for email, name, fpath in rows:
            author_names.setdefault(email, name)
            file_authors[fpath].add(email)
        pair_shared: Dict[Tuple[str, str], int] = defaultdict(int)
        for fpath, authors in file_authors.items():
            if len(authors) > 25:
                continue
            alist = sorted(authors)
            for i in range(len(alist)):
                for j in range(i + 1, len(alist)):
                    pair_shared[(alist[i], alist[j])] += 1
        nodes = [
            GraphNode(
                id=email,
                label=author_names.get(email, email),
                data={
                    "email": email,
                    "commit_count": author_commits.get(email, 0),
                    "kind": "contributor",
                    "evidence_kind": "confirmed",
                },
            )
            for email in sorted(author_names.keys())[:limit]
        ]
        node_set = {n.id for n in nodes}
        edges = [
            GraphEdge(
                id=f"collab-{a}-{b}",
                source=a,
                target=b,
                data={"weight": w, "label": f"{w} shared files", "evidence_kind": "inferred_statistical"},
            )
            for (a, b), w in sorted(pair_shared.items(), key=lambda x: -x[1])[:limit]
            if a in node_set and b in node_set
        ]
        return GraphResponse(
            graph_type=graph_type,
            repository_id=repo.id,
            nodes=nodes,
            edges=edges,
            meta={
                "total_nodes": len(nodes),
                "total_edges": len(edges),
                "evidence_note": "Contributors linked when they modified the same files in Git history.",
            },
        )

    raise ValueError(f"Unsupported graph type: {graph_type}")


def compare_repository_snapshots(
    db: Session,
    repo: Repository,
    ref_a: str,
    ref_b: str,
) -> Dict[str, Any]:
    """Compare two commits, tags, or branches safely using read-only Git objects."""
    repo_path = Path(repo.source_path)
    snap_a = analyze_snapshot(repo_path, ref=ref_a)
    snap_b = analyze_snapshot(repo_path, ref=ref_b)
    return compare_snapshots(snap_a, snap_b, label_a=ref_a, label_b=ref_b)


def get_evolution_timeline(db: Session, repo: Repository) -> Dict[str, Any]:
    """Return chronological evolution milestones grounded in real commits."""
    commits = list(
        db.scalars(
            select(Commit)
            .where(Commit.repository_id == repo.id)
            .order_by(Commit.committed_at.asc())
        )
    )
    events = []
    cum_add = 0
    cum_del = 0
    for idx, c in enumerate(commits):
        cum_add += c.additions
        cum_del += c.deletions
        refs = json.loads(c.refs_json or "[]")
        is_significant = (
            idx == 0
            or idx == len(commits) - 1
            or c.is_merge
            or len(refs) > 0
            or c.files_changed_count >= 5
            or (c.additions + c.deletions) >= 100
        )
        events.append(
            {
                "commit_id": c.id,
                "sha": c.sha,
                "short_sha": c.short_sha,
                "date": c.committed_at.isoformat(),
                "author_name": c.author_name,
                "subject": c.subject,
                "is_merge": c.is_merge,
                "refs": refs,
                "files_changed": c.files_changed_count,
                "additions": c.additions,
                "deletions": c.deletions,
                "net_lines": cum_add - cum_del,
                "significant": is_significant,
            }
        )
    return {
        "repository_id": repo.id,
        "total_commits": len(commits),
        "events": events,
    }


def get_repository_analytics(db: Session, repo: Repository) -> Dict[str, Any]:
    """Phase 5 analytics: hotspots, churn, ownership, complexity summary, directory activity."""
    files = list(
        db.scalars(select(File).where(File.repository_id == repo.id, File.is_tracked.is_(True)))
    )
    head_meta = _get_head_metrics(db, repo)
    fmetrics = head_meta.get("files", {})

    hotspots = []
    for f in files:
        fm = fmetrics.get(f.path, {})
        comp = int(fm.get("cyclomatic_complexity", 0))
        churn = f.total_additions + f.total_deletions
        # Deterministic hotspot index = commit_count * (complexity + 1)
        hotspot_score = f.commit_count * (comp + 1)
        hotspots.append(
            {
                "file_id": f.id,
                "path": f.path,
                "language": f.language,
                "directory": f.directory or "(root)",
                "commits": f.commit_count,
                "churn": churn,
                "additions": f.total_additions,
                "deletions": f.total_deletions,
                "loc": int(fm.get("lines_of_code", 0)),
                "complexity": comp,
                "functions": int(fm.get("function_count", 0)),
                "classes": int(fm.get("class_count", 0)),
                "hotspot_score": hotspot_score,
            }
        )
    hotspots.sort(key=lambda x: (-x["hotspot_score"], -x["commits"], x["path"]))

    # Code ownership per file (top author share)
    fc_rows = db.execute(
        select(File.path, Commit.author_name, Commit.author_email)
        .join(FileChange, FileChange.file_id == File.id)
        .join(Commit, FileChange.commit_id == Commit.id)
        .where(File.repository_id == repo.id, File.is_tracked.is_(True))
    ).all()
    ownership_counts: Dict[str, Dict[str, int]] = defaultdict(lambda: defaultdict(int))
    email_to_name: Dict[str, str] = {}
    for fpath, aname, aemail in fc_rows:
        ownership_counts[fpath][aemail] += 1
        email_to_name[aemail] = aname

    ownership = []
    for fpath, author_map in ownership_counts.items():
        total = sum(author_map.values())
        top_email, top_count = max(author_map.items(), key=lambda x: x[1])
        ownership.append(
            {
                "path": fpath,
                "primary_author": email_to_name.get(top_email, top_email),
                "primary_email": top_email,
                "primary_share_pct": round((top_count / total) * 100, 1) if total else 0.0,
                "contributor_count": len(author_map),
                "total_commits": total,
            }
        )
    ownership.sort(key=lambda x: (-x["total_commits"], x["path"]))

    # Directory activity heatmap data
    dir_stats: Dict[str, Dict[str, Any]] = defaultdict(
        lambda: {"directory": "", "files": 0, "commits": 0, "churn": 0, "complexity": 0}
    )
    for h in hotspots:
        d = h["directory"].split("/", 1)[0] if h["directory"] != "(root)" else "(root)"
        ds = dir_stats[d]
        ds["directory"] = d
        ds["files"] += 1
        ds["commits"] += h["commits"]
        ds["churn"] += h["churn"]
        ds["complexity"] += h["complexity"]
    directory_activity = sorted(dir_stats.values(), key=lambda x: (-x["commits"], -x["churn"]))

    return {
        "summary": {
            "total_loc": head_meta.get("total_loc", 0),
            "total_complexity": head_meta.get("total_complexity", 0),
            "total_functions": head_meta.get("total_functions", 0),
            "total_classes": head_meta.get("total_classes", 0),
            "parsed_files": head_meta.get("parsed_files_count", 0),
            "unsupported_files": head_meta.get("unsupported_files_count", 0),
        },
        "hotspots": hotspots[:30],
        "ownership": ownership[:30],
        "directory_activity": directory_activity[:20],
    }


def get_learning_journey(db: Session, repo: Repository) -> Dict[str, Any]:
    languages = json.loads(repo.languages_json or "[]")
    entry_points = json.loads(repo.entry_points_json or "[]")
    top_contributors = [
        {
            "name": c.name,
            "email": c.email,
            "commit_count": c.commit_count,
            "additions": c.additions,
            "deletions": c.deletions,
        }
        for c in db.scalars(
            select(Contributor)
            .where(Contributor.repository_id == repo.id)
            .order_by(Contributor.commit_count.desc())
            .limit(8)
        )
    ]
    recent_commits = [
        {
            "short_sha": c.short_sha,
            "sha": c.sha,
            "subject": c.subject,
            "author_name": c.author_name,
            "committed_at": c.committed_at.isoformat(),
        }
        for c in db.scalars(
            select(Commit)
            .where(Commit.repository_id == repo.id)
            .order_by(Commit.committed_at.desc())
            .limit(6)
        )
    ]
    merge_count = len(
        list(db.scalars(select(Commit.id).where(Commit.repository_id == repo.id, Commit.is_merge.is_(True))))
    )
    dep_row = db.scalar(
        select(Relationship).where(
            Relationship.repository_id == repo.id,
            Relationship.relationship_type == "static_dependency",
        )
    )
    top_dep = (
        {"source": dep_row.source_path, "target": dep_row.target_path} if dep_row else None
    )
    cpl_row = db.scalar(
        select(Relationship)
        .where(
            Relationship.repository_id == repo.id,
            Relationship.relationship_type == "change_coupling",
        )
        .order_by(Relationship.weight.desc())
    )
    top_coupling = None
    if cpl_row:
        ev = json.loads(cpl_row.evidence_json or "{}")
        top_coupling = {
            "source": cpl_row.source_path,
            "target": cpl_row.target_path,
            "weight": cpl_row.weight,
            "shared_commits": ev.get("shared_commits", 0),
        }

    tracked = list(
        db.scalars(select(File).where(File.repository_id == repo.id, File.is_tracked.is_(True)))
    )
    dir_map: Dict[str, Dict[str, Any]] = defaultdict(lambda: {"directory": "", "files": 0, "commits": 0})
    for f in tracked:
        d = f.directory.split("/", 1)[0] if f.directory else "(root)"
        dir_map[d]["directory"] = d
        dir_map[d]["files"] += 1
        dir_map[d]["commits"] += f.commit_count
    top_dirs = sorted(dir_map.values(), key=lambda x: (-x["commits"], -x["files"]))

    progress_rows = list(
        db.scalars(select(LearningProgress).where(LearningProgress.repository_id == repo.id))
    )
    progress_map = {
        p.stage_key: {"completed": p.completed, "score": p.score} for p in progress_rows
    }

    return build_learning_path(
        repo_name=repo.name,
        total_commits=repo.total_commits,
        total_files=repo.total_files,
        total_contributors=repo.total_contributors,
        total_branches=repo.total_branches,
        languages=languages,
        entry_points=entry_points,
        top_contributors=top_contributors,
        recent_commits=recent_commits,
        top_dep=top_dep,
        top_coupling=top_coupling,
        top_dirs=top_dirs,
        merge_count=merge_count,
        progress_map=progress_map,
    )


def update_learning_stage_progress(
    db: Session,
    repo: Repository,
    stage_key: str,
    completed: bool,
    score: Optional[int] = None,
) -> Dict[str, Any]:
    existing = db.scalar(
        select(LearningProgress).where(
            LearningProgress.repository_id == repo.id,
            LearningProgress.stage_key == stage_key,
        )
    )
    if existing is None:
        existing = LearningProgress(
            repository_id=repo.id,
            stage_key=stage_key,
            completed=completed,
            score=score,
        )
        db.add(existing)
    else:
        existing.completed = completed
        if score is not None:
            existing.score = score
    db.commit()
    return get_learning_journey(db, repo)
