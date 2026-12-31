"""Change Impact Explorer (Phase 2).

Clearly separates 5 evidence categories so users know why a component is listed
as "potentially affected":
1. Direct structural dependencies (imports this file uses)
2. Reverse structural dependencies (files that import this file)
3. Historical co-change relationships (statistical, NOT imports)
4. Same-module / same-directory relationships
"""
from __future__ import annotations

import json
import os
from typing import Any, Dict, List


def compute_file_impact(
    file_path: str,
    static_deps: List[Dict[str, Any]],
    coupling_rels: List[Dict[str, Any]],
    same_dir_files: List[str],
) -> Dict[str, Any]:
    """Compute evidence-categorized potentially affected components for a file."""
    direct_deps: List[Dict[str, Any]] = []
    reverse_deps: List[Dict[str, Any]] = []

    for d in static_deps:
        if d["source_path"] == file_path:
            direct_deps.append(
                {
                    "path": d["target_path"],
                    "category": "direct_structural_dependency",
                    "evidence_kind": "confirmed",
                    "reason": f"Directly imported by {os.path.basename(file_path)}",
                    "evidence": d.get("evidence", {}),
                }
            )
        elif d["target_path"] == file_path:
            reverse_deps.append(
                {
                    "path": d["source_path"],
                    "category": "reverse_structural_dependency",
                    "evidence_kind": "confirmed",
                    "reason": f"Imports {os.path.basename(file_path)} — may be affected by interface changes",
                    "evidence": d.get("evidence", {}),
                }
            )

    co_changes: List[Dict[str, Any]] = []
    for c in coupling_rels:
        if c["source_path"] == file_path:
            other = c["target_path"]
        elif c["target_path"] == file_path:
            other = c["source_path"]
        else:
            continue
        ev = c.get("evidence", {})
        shared = ev.get("shared_commits", 0)
        co_changes.append(
            {
                "path": other,
                "category": "historical_co_change",
                "evidence_kind": "inferred_statistical",
                "reason": f"Changed alongside {os.path.basename(file_path)} in {shared} commit(s) (historical correlation, not an import)",
                "weight": c.get("weight", 0),
                "evidence": ev,
            }
        )

    co_changes.sort(key=lambda x: (-x.get("weight", 0), x["path"]))

    seen_other = {x["path"] for x in direct_deps + reverse_deps + co_changes}
    same_module = [
        {
            "path": p,
            "category": "same_module",
            "evidence_kind": "structural_proximity",
            "reason": "Resides in the same directory/package",
        }
        for p in sorted(same_dir_files)
        if p != file_path and p not in seen_other
    ][:20]

    return {
        "file_path": file_path,
        "summary": {
            "direct_dependencies": len(direct_deps),
            "reverse_dependencies": len(reverse_deps),
            "historical_co_changes": len(co_changes),
            "same_module_peers": len(same_module),
        },
        "categories": {
            "direct_structural_dependencies": direct_deps,
            "reverse_structural_dependencies": reverse_deps,
            "historical_co_changes": co_changes,
            "same_module_relationships": same_module,
        },
        "disclaimer": (
            "Listed components are potentially affected based on deterministic evidence. "
            "Co-change coupling is statistical and does not prove a runtime breakage or static import."
        ),
    }
