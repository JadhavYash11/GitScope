"""Historical change coupling analyzer.

Important product rule:
- Co-change coupling is a STATISTICAL / HISTORICAL relationship derived purely
  from Git commits where two files changed together.
- It must NEVER be labeled as a static source-code dependency.
"""
from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass
from itertools import combinations
from typing import Dict, List, Set, Tuple


@dataclass
class CouplingPair:
    source_path: str
    target_path: str
    shared_commits: int
    source_commits: int
    target_commits: int
    coupling_ratio: float  # Jaccard similarity: shared / (A + B - shared)
    confidence_a_to_b: float  # shared / A
    confidence_b_to_a: float  # shared / B
    commit_shas: List[str]


def compute_change_coupling(
    commit_files: List[Tuple[str, List[str]]],
    tracked_paths: Set[str],
    min_shared: int = 2,
    max_files_per_commit: int = 35,
) -> List[CouplingPair]:
    """Compute pairwise historical co-change coupling deterministically.

    Skips huge bulk commits (> max_files_per_commit) such as initial imports or
    mass formatter runs so coupling reflects meaningful recurring co-changes.
    """
    file_commit_count: Dict[str, int] = defaultdict(int)
    pair_commits: Dict[Tuple[str, str], List[str]] = defaultdict(list)

    for sha, paths in commit_files:
        unique = sorted({p for p in paths if p in tracked_paths})
        for p in unique:
            file_commit_count[p] += 1
        if len(unique) < 2 or len(unique) > max_files_per_commit:
            continue
        for a, b in combinations(unique, 2):
            pair_commits[(a, b)].append(sha)

    results: List[CouplingPair] = []
    for (a, b), shas in pair_commits.items():
        shared = len(shas)
        if shared < min_shared:
            continue
        ca = file_commit_count[a]
        cb = file_commit_count[b]
        union = ca + cb - shared
        ratio = round(shared / union, 3) if union > 0 else 0.0
        results.append(
            CouplingPair(
                source_path=a,
                target_path=b,
                shared_commits=shared,
                source_commits=ca,
                target_commits=cb,
                coupling_ratio=ratio,
                confidence_a_to_b=round(shared / ca, 3) if ca > 0 else 0.0,
                confidence_b_to_a=round(shared / cb, 3) if cb > 0 else 0.0,
                commit_shas=shas[:15],
            )
        )

    results.sort(key=lambda r: (-r.shared_commits, -r.coupling_ratio, r.source_path, r.target_path))
    return results
