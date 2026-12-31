"""Deterministic 6-stage repository learning engine (Phase 4).

Uses strictly rule-based templates populated with real repository analysis data.
Zero LLMs or external AI services.
"""
from __future__ import annotations

from typing import Any, Dict, List


GLOSSARY = [
    {"term": "Repository", "definition": "A project folder tracked by Git containing source files and their complete change history."},
    {"term": "Commit", "definition": "A recorded snapshot of changes in Git with an author, timestamp, message, and unique SHA hash."},
    {"term": "Branch", "definition": "A movable pointer to a commit, allowing parallel development without disturbing the main codebase."},
    {"term": "Merge Commit", "definition": "A commit with two or more parent commits that combines histories from separate branches."},
    {"term": "Static Dependency", "definition": "A confirmed import or require relationship directly parsed from source code."},
    {"term": "Change Coupling", "definition": "A statistical historical pattern where two files change together in the same commits. It does NOT prove one file imports the other."},
    {"term": "Cyclomatic Complexity", "definition": "A count of independent decision paths (if/for/while/boolean operators) inside a file or function."},
    {"term": "Bus Factor", "definition": "The number of contributors who must leave before critical project knowledge is lost."},
]


def build_learning_path(
    repo_name: str,
    total_commits: int,
    total_files: int,
    total_contributors: int,
    total_branches: int,
    languages: List[Dict[str, Any]],
    entry_points: List[str],
    top_contributors: List[Dict[str, Any]],
    recent_commits: List[Dict[str, Any]],
    top_dep: Dict[str, Any] | None,
    top_coupling: Dict[str, Any] | None,
    top_dirs: List[Dict[str, Any]],
    merge_count: int,
    progress_map: Dict[str, Dict[str, Any]],
) -> Dict[str, Any]:
    """Generate a deterministic, evidence-backed 6-stage learning journey."""
    primary_lang = languages[0]["language"] if languages else "Unknown"
    primary_pct = languages[0]["percentage"] if languages else 0
    top_contrib = top_contributors[0] if top_contributors else None
    sample_commit = recent_commits[0] if recent_commits else None

    if top_coupling:
        coupling_explanation = (
            f"'{top_coupling['source']}' and '{top_coupling['target']}' changed together in "
            f"{top_coupling['shared_commits']} commits (coupling ratio {top_coupling['weight']}). "
            f"This is called change coupling — a historical relationship that does not prove one file imports the other."
        )
    else:
        coupling_explanation = (
            "No recurring co-change pairs reached the threshold yet in this repository. "
            "As more commits modify multiple files together, GitScope highlights statistical change coupling here."
        )

    if top_dep:
        dep_explanation = (
            f"Static parsing confirmed that '{top_dep['source']}' directly imports '{top_dep['target']}'. "
            f"Unlike co-change coupling, this is a confirmed structural dependency."
        )
    else:
        dep_explanation = (
            "No internal Python/JS/TS imports between tracked files were detected yet. "
            "Repositories with multiple modules will display confirmed import links here."
        )

    stages = [
        {
            "key": "stage_1_repository",
            "number": 1,
            "title": "Meet the Repository",
            "subtitle": "Files, languages, directories, and entry points",
            "summary": (
                f"'{repo_name}' contains {total_files} tracked files across {len(top_dirs)} top-level "
                f"directories. Its primary language is {primary_lang} ({primary_pct}% of tracked code bytes)."
            ),
            "evidence": {
                "languages": languages[:5],
                "entry_points": entry_points[:6],
                "top_directories": top_dirs[:6],
            },
            "task": "Identify the primary programming language and locate at least one likely entry point in the Overview tab.",
            "knowledge_check": {
                "question": f"Which language makes up the largest share of tracked bytes in '{repo_name}'?",
                "options": list(dict.fromkeys([primary_lang, "COBOL", "Assembly", "Fortran"])),
                "correct_answer": primary_lang,
                "explanation": f"Static extension analysis shows {primary_lang} accounts for {primary_pct}% of tracked file bytes.",
            },
        },
        {
            "key": "stage_2_contributors",
            "number": 2,
            "title": "Meet the Contributors",
            "subtitle": "Who built the project and how collaboration appears",
            "summary": (
                f"This repository has {total_contributors} contributor"
                f"{'' if total_contributors == 1 else 's'} recorded in Git history. "
                + (
                    f"The most active contributor is {top_contrib['name']} with {top_contrib['commit_count']} commits."
                    if top_contrib
                    else "No contributor records found."
                )
            ),
            "evidence": {"top_contributors": top_contributors[:5]},
            "task": "Review the top contributors and check whether knowledge is shared across multiple developers.",
            "knowledge_check": {
                "question": "How does GitScope identify contributors in this repository?",
                "options": [
                    "By aggregating commits using normalized author email",
                    "By guessing from file names",
                    "By querying an external LLM",
                    "By counting README lines",
                ],
                "correct_answer": "By aggregating commits using normalized author email",
                "explanation": "Contributors are deterministically aggregated from actual Git commit author email metadata.",
            },
        },
        {
            "key": "stage_3_history",
            "number": 3,
            "title": "Explore Its History",
            "subtitle": "Commits, branches, merges, and how software changes",
            "summary": (
                f"'{repo_name}' records {total_commits} commits across {total_branches} local branch"
                f"{'' if total_branches == 1 else 'es'}, including {merge_count} merge commit"
                f"{'' if merge_count == 1 else 's'}."
                + (
                    f" The latest commit is {sample_commit['short_sha']}: \"{sample_commit['subject']}\"."
                    if sample_commit
                    else ""
                )
            ),
            "evidence": {"recent_commits": recent_commits[:4], "merge_count": merge_count},
            "task": "Open History Explorer and click any commit node in the Commit History Graph to inspect its changed files.",
            "knowledge_check": {
                "question": "What distinguishes a merge commit in Git's commit graph?",
                "options": [
                    "It has two or more parent commits",
                    "It never contains a commit message",
                    "It deletes the repository history",
                    "It always has zero branches",
                ],
                "correct_answer": "It has two or more parent commits",
                "explanation": "GitScope renders merge commits as diamond nodes whenever parent_shas has length > 1.",
            },
        },
        {
            "key": "stage_4_connections",
            "number": 4,
            "title": "Discover Connected Files",
            "subtitle": "Static dependencies vs. historical change coupling",
            "summary": f"{dep_explanation} {coupling_explanation}",
            "evidence": {"top_dependency": top_dep, "top_coupling": top_coupling},
            "task": "Open File Intelligence and compare the 'Static Dependencies' tab against the 'Change Coupling' tab.",
            "knowledge_check": {
                "question": "If two files change together in 8 commits, does that prove one file imports the other?",
                "options": [
                    "No — co-change is a statistical historical relationship, not a static import",
                    "Yes — Git commits automatically create import statements",
                    "Yes — only if both files are in Markdown",
                    "No — Git never records multiple files in one commit",
                ],
                "correct_answer": "No — co-change is a statistical historical relationship, not a static import",
                "explanation": "GitScope always keeps confirmed static imports separate from inferred co-change coupling.",
            },
        },
        {
            "key": "stage_5_architecture",
            "number": 5,
            "title": "Explore Architecture",
            "subtitle": "How directories and modules organize responsibilities",
            "summary": (
                f"Code is grouped across {len(top_dirs)} top-level areas. "
                + (
                    f"The busiest area is '{top_dirs[0]['directory']}' ({top_dirs[0]['files']} files, {top_dirs[0]['commits']} commit touches)."
                    if top_dirs
                    else ""
                )
            ),
            "evidence": {"top_directories": top_dirs[:6]},
            "task": "Open Relationship Explorer and switch between the Static Dependency Graph and Module Dependency Graph.",
            "knowledge_check": {
                "question": "Why does GitScope use deterministic AST/static parsing instead of an AI model?",
                "options": [
                    "To produce reproducible, evidence-backed results locally without hallucinations",
                    "Because Python cannot read text files",
                    "To avoid storing data in SQLite",
                    "Because Git repositories have no structure",
                ],
                "correct_answer": "To produce reproducible, evidence-backed results locally without hallucinations",
                "explanation": "Deterministic static analysis guarantees every edge corresponds to a real line in source code.",
            },
        },
        {
            "key": "stage_6_evolution",
            "number": 6,
            "title": "Understand Software Evolution",
            "subtitle": "Comparing two real points in repository history",
            "summary": (
                f"With {total_commits} commits available, you can compare any earlier commit against "
                "HEAD in Evolution Studio to observe added files, removed modules, dependency changes, and complexity shifts."
            ),
            "evidence": {"total_commits": total_commits},
            "task": "Open Evolution Studio, pick an earlier commit and the latest commit, and run a side-by-side comparison.",
            "knowledge_check": {
                "question": "How does GitScope inspect historical snapshots safely?",
                "options": [
                    "By reading Git objects directly without modifying the working tree",
                    "By running git reset --hard on your branch",
                    "By executing build scripts from old commits",
                    "By guessing what old code looked like",
                ],
                "correct_answer": "By reading Git objects directly without modifying the working tree",
                "explanation": "Evolution Studio uses read-only Git object commands (git ls-tree / git show) so your files stay untouched.",
            },
        },
    ]

    completed_count = 0
    for st in stages:
        prog = progress_map.get(st["key"], {})
        st["completed"] = bool(prog.get("completed", False))
        st["score"] = prog.get("score")
        if st["completed"]:
            completed_count += 1

    return {
        "repository_name": repo_name,
        "completed_stages": completed_count,
        "total_stages": len(stages),
        "completion_percentage": round((completed_count / len(stages)) * 100),
        "stages": stages,
        "glossary": GLOSSARY,
        "engine_note": "Generated deterministically using rule-based templates and actual repository analysis data (no LLM).",
    }
