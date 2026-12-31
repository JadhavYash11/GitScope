"""Static dependency, entity, and complexity analyzer for any Git ref.

Reads file blobs directly from Git objects (`git show <ref>:<path>`) so:
- It never modifies the repository working tree.
- It works identically for HEAD and any historical commit/tag/branch snapshot.
- It never executes imported repository code.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path
from typing import Dict, List, Optional, Set, Tuple

from app.analysis_engine.git_analyzer.analyzer import (
    GitAnalysisError,
    _run_git,
    detect_language,
)
from app.analysis_engine.source_parser import (
    ParsedEntity,
    ParsedFileResult,
    build_python_module_index,
    parse_source_content,
    resolve_import_to_repo_file,
)

SUPPORTED_ANALYSIS_LANGUAGES = {"Python", "JavaScript", "TypeScript"}
MAX_BLOB_BYTES = 512 * 1024  # 512 KB cap to stay lightweight on 16 GB MacBook Air
MAX_FILES_PER_SNAPSHOT = 800


@dataclass
class StaticDependencyEdge:
    source_path: str
    target_path: str
    raw_module: str
    imported_names: List[str]
    line: int
    kind: str


@dataclass
class FileMetricSnapshot:
    path: str
    language: str
    supported: bool
    size_bytes: int
    lines_of_code: int
    blank_lines: int
    comment_lines: int
    cyclomatic_complexity: int
    function_count: int
    class_count: int
    parse_error: Optional[str] = None
    entities: List[ParsedEntity] = field(default_factory=list)


@dataclass
class SnapshotAnalysisResult:
    commit_sha: str
    tracked_paths: List[str]
    directories: List[str]
    file_metrics: Dict[str, FileMetricSnapshot]
    dependencies: List[StaticDependencyEdge]
    total_loc: int
    total_complexity: int
    total_functions: int
    total_classes: int
    parsed_files_count: int
    unsupported_files_count: int


def _list_tree_files(repo_path: Path, ref: str) -> List[Tuple[str, int]]:
    out = _run_git(repo_path, ["ls-tree", "-r", "-l", ref])
    items: List[Tuple[str, int]] = []
    for line in out.splitlines():
        if not line or "\t" not in line:
            continue
        meta, path_str = line.split("\t", 1)
        parts = meta.split()
        if len(parts) < 4 or parts[1] != "blob":
            continue
        size = int(parts[3]) if parts[3].isdigit() else 0
        items.append((path_str.replace("\\", "/"), size))
    return items


def _read_git_blob(repo_path: Path, ref: str, file_path: str) -> Optional[str]:
    try:
        return _run_git(repo_path, ["show", f"{ref}:{file_path}"], timeout=15)
    except GitAnalysisError:
        return None


def analyze_snapshot(
    repo_path: Path,
    ref: str = "HEAD",
    max_files: int = MAX_FILES_PER_SNAPSHOT,
) -> SnapshotAnalysisResult:
    """Analyze tracked files, symbols, complexity, and static imports at a Git ref."""
    resolved_sha = _run_git(repo_path, ["rev-parse", ref]).strip()
    tree_entries = _list_tree_files(repo_path, resolved_sha)
    all_paths_list = [p for p, _ in tree_entries]
    all_paths_set: Set[str] = set(all_paths_list)

    directories = sorted({p.rsplit("/", 1)[0] for p in all_paths_list if "/" in p})
    py_module_index = build_python_module_index(all_paths_list)

    file_metrics: Dict[str, FileMetricSnapshot] = {}
    dependencies: List[StaticDependencyEdge] = []
    seen_dep_keys: Set[Tuple[str, str, int]] = set()

    total_loc = 0
    total_complexity = 0
    total_functions = 0
    total_classes = 0
    parsed_count = 0
    unsupported_count = 0

    for path_str, size_bytes in tree_entries[:max_files]:
        _, lang = detect_language(path_str)
        if lang not in SUPPORTED_ANALYSIS_LANGUAGES or size_bytes > MAX_BLOB_BYTES:
            unsupported_count += 1
            file_metrics[path_str] = FileMetricSnapshot(
                path=path_str,
                language=lang,
                supported=False,
                size_bytes=size_bytes,
                lines_of_code=0,
                blank_lines=0,
                comment_lines=0,
                cyclomatic_complexity=0,
                function_count=0,
                class_count=0,
            )
            continue

        content = _read_git_blob(repo_path, resolved_sha, path_str)
        if content is None:
            unsupported_count += 1
            continue

        parsed: ParsedFileResult = parse_source_content(path_str, lang, content)
        parsed_count += 1
        fn_count = sum(1 for e in parsed.entities if e.entity_type in ("function", "method"))
        cls_count = sum(1 for e in parsed.entities if e.entity_type == "class")

        total_loc += parsed.lines_of_code
        total_complexity += parsed.cyclomatic_complexity
        total_functions += fn_count
        total_classes += cls_count

        file_metrics[path_str] = FileMetricSnapshot(
            path=path_str,
            language=lang,
            supported=True,
            size_bytes=size_bytes,
            lines_of_code=parsed.lines_of_code,
            blank_lines=parsed.blank_lines,
            comment_lines=parsed.comment_lines,
            cyclomatic_complexity=parsed.cyclomatic_complexity,
            function_count=fn_count,
            class_count=cls_count,
            parse_error=parsed.parse_error,
            entities=parsed.entities,
        )

        for imp in parsed.imports:
            target = resolve_import_to_repo_file(
                source_path=path_str,
                imp=imp,
                all_paths=all_paths_set,
                py_module_index=py_module_index,
            )
            if target:
                key = (path_str, target, imp.line)
                if key not in seen_dep_keys:
                    seen_dep_keys.add(key)
                    dependencies.append(
                        StaticDependencyEdge(
                            source_path=path_str,
                            target_path=target,
                            raw_module=imp.raw_module,
                            imported_names=imp.imported_names,
                            line=imp.line,
                            kind=imp.kind,
                        )
                    )

    return SnapshotAnalysisResult(
        commit_sha=resolved_sha,
        tracked_paths=all_paths_list,
        directories=directories,
        file_metrics=file_metrics,
        dependencies=dependencies,
        total_loc=total_loc,
        total_complexity=total_complexity,
        total_functions=total_functions,
        total_classes=total_classes,
        parsed_files_count=parsed_count,
        unsupported_files_count=unsupported_count,
    )
