"""Historical architecture evolution comparator (Phase 3).

Compares two real Git snapshots side by side:
- Files added, removed, modified
- Directories added, removed
- Static dependencies added, removed, unchanged
- Functions and classes added, removed
- Complexity and LOC deltas
Every reported delta references the exact earlier and later commit SHAs.
"""
from __future__ import annotations

from typing import Any, Dict, List, Set, Tuple

from app.analysis_engine.dependency_analyzer import SnapshotAnalysisResult


def _dep_key(source: str, target: str) -> Tuple[str, str]:
    return (source, target)


def compare_snapshots(
    snap_a: SnapshotAnalysisResult,
    snap_b: SnapshotAnalysisResult,
    label_a: str,
    label_b: str,
) -> Dict[str, Any]:
    """Deterministically diff two analyzed historical repository snapshots."""
    paths_a: Set[str] = set(snap_a.tracked_paths)
    paths_b: Set[str] = set(snap_b.tracked_paths)

    added_files = sorted(paths_b - paths_a)
    removed_files = sorted(paths_a - paths_b)
    common_files = sorted(paths_a & paths_b)

    modified_files: List[Dict[str, Any]] = []
    added_entities: List[Dict[str, Any]] = []
    removed_entities: List[Dict[str, Any]] = []
    complexity_changes: List[Dict[str, Any]] = []

    for p in common_files:
        ma = snap_a.file_metrics.get(p)
        mb = snap_b.file_metrics.get(p)
        if not ma or not mb:
            continue
        loc_delta = mb.lines_of_code - ma.lines_of_code
        comp_delta = mb.cyclomatic_complexity - ma.cyclomatic_complexity
        size_delta = mb.size_bytes - ma.size_bytes

        ents_a = {(e.entity_type, e.qualified_name) for e in ma.entities}
        ents_b = {(e.entity_type, e.qualified_name) for e in mb.entities}
        for etype, qname in sorted(ents_b - ents_a):
            added_entities.append({"file_path": p, "entity_type": etype, "name": qname})
        for etype, qname in sorted(ents_a - ents_b):
            removed_entities.append({"file_path": p, "entity_type": etype, "name": qname})

        if loc_delta != 0 or comp_delta != 0 or size_delta != 0 or ents_a != ents_b:
            modified_files.append(
                {
                    "path": p,
                    "language": mb.language,
                    "loc_before": ma.lines_of_code,
                    "loc_after": mb.lines_of_code,
                    "loc_delta": loc_delta,
                    "complexity_before": ma.cyclomatic_complexity,
                    "complexity_after": mb.cyclomatic_complexity,
                    "complexity_delta": comp_delta,
                    "functions_delta": mb.function_count - ma.function_count,
                    "classes_delta": mb.class_count - ma.class_count,
                }
            )
        if comp_delta != 0:
            complexity_changes.append(
                {
                    "path": p,
                    "before": ma.cyclomatic_complexity,
                    "after": mb.cyclomatic_complexity,
                    "delta": comp_delta,
                }
            )

    # Also record entities from newly added/removed files
    for p in added_files:
        mb = snap_b.file_metrics.get(p)
        if mb:
            for e in mb.entities:
                added_entities.append({"file_path": p, "entity_type": e.entity_type, "name": e.qualified_name})
    for p in removed_files:
        ma = snap_a.file_metrics.get(p)
        if ma:
            for e in ma.entities:
                removed_entities.append({"file_path": p, "entity_type": e.entity_type, "name": e.qualified_name})

    dirs_a = set(snap_a.directories)
    dirs_b = set(snap_b.directories)
    added_dirs = sorted(dirs_b - dirs_a)
    removed_dirs = sorted(dirs_a - dirs_b)

    deps_a = {_dep_key(d.source_path, d.target_path): d for d in snap_a.dependencies}
    deps_b = {_dep_key(d.source_path, d.target_path): d for d in snap_b.dependencies}
    added_deps = [
        {"source": k[0], "target": k[1], "kind": deps_b[k].kind, "raw_module": deps_b[k].raw_module}
        for k in sorted(set(deps_b.keys()) - set(deps_a.keys()))
    ]
    removed_deps = [
        {"source": k[0], "target": k[1], "kind": deps_a[k].kind, "raw_module": deps_a[k].raw_module}
        for k in sorted(set(deps_a.keys()) - set(deps_b.keys()))
    ]
    unchanged_deps = [
        {"source": k[0], "target": k[1]}
        for k in sorted(set(deps_a.keys()) & set(deps_b.keys()))
    ]

    complexity_changes.sort(key=lambda x: -abs(x["delta"]))

    # Build side-by-side node sets with consistent file IDs and change status
    mod_path_set = {m["path"] for m in modified_files}
    def _build_nodes(snap: SnapshotAnalysisResult, side: str) -> List[Dict[str, Any]]:
        nodes = []
        for p in sorted(snap.tracked_paths)[:120]:
            if side == "before":
                status = "removed" if p in removed_files else ("modified" if p in mod_path_set else "unchanged")
            else:
                status = "added" if p in added_files else ("modified" if p in mod_path_set else "unchanged")
            fm = snap.file_metrics.get(p)
            nodes.append(
                {
                    "id": p,
                    "label": p.rsplit("/", 1)[-1],
                    "directory": p.rsplit("/", 1)[0] if "/" in p else "(root)",
                    "status": status,
                    "language": fm.language if fm else "Other",
                    "loc": fm.lines_of_code if fm else 0,
                    "complexity": fm.cyclomatic_complexity if fm else 0,
                }
            )
        return nodes

    return {
        "snapshot_a": {
            "ref": label_a,
            "commit_sha": snap_a.commit_sha,
            "total_files": len(snap_a.tracked_paths),
            "parsed_files": snap_a.parsed_files_count,
            "total_loc": snap_a.total_loc,
            "total_complexity": snap_a.total_complexity,
            "total_functions": snap_a.total_functions,
            "total_classes": snap_a.total_classes,
            "dependency_count": len(deps_a),
            "nodes": _build_nodes(snap_a, "before"),
            "edges": [{"source": d[0], "target": d[1], "status": "removed" if d not in deps_b else "unchanged"} for d in sorted(deps_a.keys())],
        },
        "snapshot_b": {
            "ref": label_b,
            "commit_sha": snap_b.commit_sha,
            "total_files": len(snap_b.tracked_paths),
            "parsed_files": snap_b.parsed_files_count,
            "total_loc": snap_b.total_loc,
            "total_complexity": snap_b.total_complexity,
            "total_functions": snap_b.total_functions,
            "total_classes": snap_b.total_classes,
            "dependency_count": len(deps_b),
            "nodes": _build_nodes(snap_b, "after"),
            "edges": [{"source": d[0], "target": d[1], "status": "added" if d not in deps_a else "unchanged"} for d in sorted(deps_b.keys())],
        },
        "summary": {
            "files_added": len(added_files),
            "files_removed": len(removed_files),
            "files_modified": len(modified_files),
            "directories_added": len(added_dirs),
            "directories_removed": len(removed_dirs),
            "dependencies_added": len(added_deps),
            "dependencies_removed": len(removed_deps),
            "entities_added": len(added_entities),
            "entities_removed": len(removed_entities),
            "loc_delta": snap_b.total_loc - snap_a.total_loc,
            "complexity_delta": snap_b.total_complexity - snap_a.total_complexity,
            "functions_delta": snap_b.total_functions - snap_a.total_functions,
            "classes_delta": snap_b.total_classes - snap_a.total_classes,
        },
        "diff": {
            "added_files": added_files,
            "removed_files": removed_files,
            "modified_files": modified_files,
            "added_directories": added_dirs,
            "removed_directories": removed_dirs,
            "added_dependencies": added_deps,
            "removed_dependencies": removed_deps,
            "unchanged_dependencies_count": len(unchanged_deps),
            "added_entities": added_entities[:100],
            "removed_entities": removed_entities[:100],
            "complexity_changes": complexity_changes[:50],
        },
        "evidence_note": (
            f"Computed deterministically from Git objects at {snap_a.commit_sha[:7]} and "
            f"{snap_b.commit_sha[:7]}. Working tree was not modified."
        ),
    }
