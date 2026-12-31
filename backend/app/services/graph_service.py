"""Graph generation service for Cytoscape.js visualizations.

Phase 1 implements the deterministic Commit History DAG (`commit-history`).
Later phases will add static dependencies, change coupling, contributor network, etc.
"""
from __future__ import annotations

import json
from typing import Dict, List, Optional, Set

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.entities import Commit, Repository
from app.schemas.repository import GraphEdge, GraphNode, GraphResponse

# Deterministic color palette for commit lanes (readable on both light & dark themes)
LANE_COLORS = [
    "#3b82f6",  # blue
    "#10b981",  # emerald
    "#f59e0b",  # amber
    "#8b5cf6",  # violet
    "#ec4899",  # pink
    "#06b6d4",  # cyan
    "#f97316",  # orange
    "#6366f1",  # indigo
]


def _assign_dag_lanes(ordered_commits: List[Commit]) -> Dict[str, int]:
    """Deterministically assign horizontal lane indices to commits in topo order.

    Commits are expected newest-first (git log --topo-order).
    """
    active_lanes: List[Optional[str]] = []
    sha_to_lane: Dict[str, int] = {}

    for commit in ordered_commits:
        sha = commit.sha
        parents: List[str] = json.loads(commit.parent_shas_json or "[]")

        # Claim existing lane waiting for this commit, or allocate a free lane.
        if sha in active_lanes:
            lane = active_lanes.index(sha)
        else:
            if None in active_lanes:
                lane = active_lanes.index(None)
                active_lanes[lane] = sha
            else:
                lane = len(active_lanes)
                active_lanes.append(sha)

        sha_to_lane[sha] = lane

        # Clear any duplicate slots pointing to this commit (from merges)
        for i, expected in enumerate(active_lanes):
            if i != lane and expected == sha:
                active_lanes[i] = None

        if not parents:
            active_lanes[lane] = None
        else:
            first_parent = parents[0]
            if first_parent in active_lanes:
                active_lanes[lane] = None
            else:
                active_lanes[lane] = first_parent

            for extra_parent in parents[1:]:
                if extra_parent not in active_lanes:
                    if None in active_lanes:
                        free_idx = active_lanes.index(None)
                        active_lanes[free_idx] = extra_parent
                    else:
                        active_lanes.append(extra_parent)

    return sha_to_lane


def build_commit_history_graph(
    db: Session,
    repo: Repository,
    limit: int = 250,
    branch_sha: Optional[str] = None,
) -> GraphResponse:
    """Build an interactive Commit History DAG for the repository."""
    commits = list(
        db.scalars(
            select(Commit)
            .where(Commit.repository_id == repo.id)
            .order_by(Commit.committed_at.desc())
            .limit(limit)
        )
    )

    if not commits:
        return GraphResponse(
            graph_type="commit-history",
            repository_id=repo.id,
            nodes=[],
            edges=[],
            meta={"total_nodes": 0, "total_edges": 0, "lane_count": 0, "truncated": False},
        )

    sha_set: Set[str] = {c.sha for c in commits}
    # If caller requests a specific branch tip, filter reachable commits within loaded set
    if branch_sha and branch_sha in sha_set:
        by_sha = {c.sha: c for c in commits}
        reachable: Set[str] = set()
        stack = [branch_sha]
        while stack:
            cur = stack.pop()
            if cur in reachable or cur not in by_sha:
                continue
            reachable.add(cur)
            for p in json.loads(by_sha[cur].parent_shas_json or "[]"):
                if p in by_sha and p not in reachable:
                    stack.append(p)
        commits = [c for c in commits if c.sha in reachable]
        sha_set = {c.sha for c in commits}

    # Recompute deterministic topo ordering within the returned window (newest-first)
    sha_to_lane = _assign_dag_lanes(commits)
    lane_count = max(sha_to_lane.values(), default=0) + 1

    nodes: List[GraphNode] = []
    edges: List[GraphEdge] = []

    for row_idx, c in enumerate(commits):
        lane = sha_to_lane.get(c.sha, 0)
        color = LANE_COLORS[lane % len(LANE_COLORS)]
        parents: List[str] = json.loads(c.parent_shas_json or "[]")
        refs: List[str] = json.loads(c.refs_json or "[]")

        short_subject = c.subject if len(c.subject) <= 44 else c.subject[:41] + "..."
        nodes.append(
            GraphNode(
                id=c.sha,
                label=f"{c.short_sha}  {short_subject}",
                data={
                    "id": c.id,
                    "sha": c.sha,
                    "short_sha": c.short_sha,
                    "subject": c.subject,
                    "author_name": c.author_name,
                    "author_email": c.author_email,
                    "committed_at": c.committed_at.isoformat(),
                    "is_merge": c.is_merge,
                    "files_changed_count": c.files_changed_count,
                    "additions": c.additions,
                    "deletions": c.deletions,
                    "refs": refs,
                    "parent_shas": parents,
                    "lane": lane,
                    "row": row_idx,
                    "color": color,
                    "has_refs": len(refs) > 0,
                    "evidence_kind": "confirmed",
                },
            )
        )

        for idx, parent_sha in enumerate(parents):
            if parent_sha in sha_set:
                edges.append(
                    GraphEdge(
                        id=f"{c.sha}->{parent_sha}",
                        source=c.sha,
                        target=parent_sha,
                        data={
                            "is_merge_edge": idx > 0,
                            "parent_index": idx,
                            "color": color,
                            "evidence_kind": "confirmed",
                        },
                    )
                )

    return GraphResponse(
        graph_type="commit-history",
        repository_id=repo.id,
        nodes=nodes,
        edges=edges,
        meta={
            "total_nodes": len(nodes),
            "total_edges": len(edges),
            "lane_count": lane_count,
            "truncated": repo.total_commits > len(nodes),
            "total_repository_commits": repo.total_commits,
            "evidence_note": "Derived directly from Git commit parent DAG (confirmed relationships).",
        },
    )
