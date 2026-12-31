"""Deterministic source-code parser for Python (AST), JavaScript, and TypeScript.

Security & determinism guarantees:
- Never executes or imports repository source code.
- Python uses stdlib `ast` for exact syntax-tree extraction.
- JS/TS uses a deterministic static lexer/pattern analyzer (no Node subprocess,
  no eval, zero external binary failures on Python 3.9).
- Clearly tags every extracted entity and import with its evidence kind.
"""
from __future__ import annotations

import ast
from dataclasses import dataclass, field
import re
from typing import Dict, List, Optional, Tuple


@dataclass
class ParsedEntity:
    entity_type: str  # "class", "function", "method"
    name: str
    qualified_name: str
    start_line: int
    end_line: int
    complexity: int
    parent_name: Optional[str] = None
    calls: List[str] = field(default_factory=list)


@dataclass
class ParsedImport:
    raw_module: str
    imported_names: List[str]
    is_relative: bool
    relative_level: int = 0
    line: int = 1
    kind: str = "import"  # "import", "from_import", "es_import", "require", "export_from"


@dataclass
class ParsedFileResult:
    path: str
    language: str
    supported: bool
    parse_error: Optional[str] = None
    lines_of_code: int = 0
    blank_lines: int = 0
    comment_lines: int = 0
    cyclomatic_complexity: int = 0
    entities: List[ParsedEntity] = field(default_factory=list)
    imports: List[ParsedImport] = field(default_factory=list)
    exports: List[str] = field(default_factory=list)


# --- Python AST Analyzer ---


def _python_node_complexity(node: ast.AST) -> int:
    """Deterministic cyclomatic complexity (McCabe approximation) for a Python AST node."""
    complexity = 1
    for child in ast.walk(node):
        if isinstance(child, (ast.If, ast.While, ast.For, ast.AsyncFor, ast.ExceptHandler, ast.With, ast.AsyncWith, ast.IfExp)):
            complexity += 1
        elif isinstance(child, ast.BoolOp):
            complexity += max(len(child.values) - 1, 0)
        elif isinstance(child, ast.comprehension):
            complexity += 1 + len(child.ifs)
    return complexity


def _python_calls_in_node(node: ast.AST) -> List[str]:
    calls: List[str] = []
    seen = set()
    for child in ast.walk(node):
        if isinstance(child, ast.Call):
            name: Optional[str] = None
            if isinstance(child.func, ast.Name):
                name = child.func.id
            elif isinstance(child.func, ast.Attribute):
                name = child.func.attr
            if name and name not in seen:
                seen.add(name)
                calls.append(name)
    return calls[:40]


def _parse_python(path: str, source: str) -> ParsedFileResult:
    lines = source.splitlines()
    blank = sum(1 for ln in lines if not ln.strip())
    comments = sum(1 for ln in lines if ln.strip().startswith("#"))
    loc = max(len(lines) - blank - comments, 0)

    result = ParsedFileResult(
        path=path,
        language="Python",
        supported=True,
        lines_of_code=loc,
        blank_lines=blank,
        comment_lines=comments,
    )

    try:
        tree = ast.parse(source, filename=path)
    except SyntaxError as exc:
        result.parse_error = f"SyntaxError at line {exc.lineno}: {exc.msg}"
        return result

    # Imports
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                result.imports.append(
                    ParsedImport(
                        raw_module=alias.name,
                        imported_names=[alias.asname or alias.name],
                        is_relative=False,
                        relative_level=0,
                        line=getattr(node, "lineno", 1),
                        kind="import",
                    )
                )
        elif isinstance(node, ast.ImportFrom):
            mod = node.module or ""
            names = [a.name for a in node.names]
            result.imports.append(
                ParsedImport(
                    raw_module=mod,
                    imported_names=names,
                    is_relative=(node.level or 0) > 0,
                    relative_level=node.level or 0,
                    line=getattr(node, "lineno", 1),
                    kind="from_import",
                )
            )

    # Top-level classes and functions + methods
    total_complexity = 1
    for node in tree.body:
        if isinstance(node, ast.ClassDef):
            end_line = getattr(node, "end_lineno", node.lineno) or node.lineno
            cls_complexity = _python_node_complexity(node)
            result.entities.append(
                ParsedEntity(
                    entity_type="class",
                    name=node.name,
                    qualified_name=node.name,
                    start_line=node.lineno,
                    end_line=end_line,
                    complexity=cls_complexity,
                )
            )
            result.exports.append(node.name)
            for item in node.body:
                if isinstance(item, (ast.FunctionDef, ast.AsyncFunctionDef)):
                    m_end = getattr(item, "end_lineno", item.lineno) or item.lineno
                    m_comp = _python_node_complexity(item)
                    total_complexity += max(m_comp - 1, 0)
                    result.entities.append(
                        ParsedEntity(
                            entity_type="method",
                            name=item.name,
                            qualified_name=f"{node.name}.{item.name}",
                            start_line=item.lineno,
                            end_line=m_end,
                            complexity=m_comp,
                            parent_name=node.name,
                            calls=_python_calls_in_node(item),
                        )
                    )
        elif isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            end_line = getattr(node, "end_lineno", node.lineno) or node.lineno
            f_comp = _python_node_complexity(node)
            total_complexity += max(f_comp - 1, 0)
            result.entities.append(
                ParsedEntity(
                    entity_type="function",
                    name=node.name,
                    qualified_name=node.name,
                    start_line=node.lineno,
                    end_line=end_line,
                    complexity=f_comp,
                    calls=_python_calls_in_node(node),
                )
            )
            result.exports.append(node.name)

    result.cyclomatic_complexity = total_complexity
    return result


# --- JS / TS Deterministic Static Analyzer ---

_JS_IMPORT_RE = re.compile(
    r"""^\s*import\s+(?:type\s+)?(?:(?P<clause>[^"';]+?)\s+from\s+)?["'](?P<mod>[^"']+)["']""",
    re.MULTILINE,
)
_JS_EXPORT_FROM_RE = re.compile(
    r"""^\s*export\s+(?:type\s+)?(?:\*|\{[^}]*\})\s+from\s+["'](?P<mod>[^"']+)["']""",
    re.MULTILINE,
)
_JS_REQUIRE_RE = re.compile(r"""require\(\s*["'](?P<mod>[^"']+)["']\s*\)""")
_JS_CLASS_RE = re.compile(r"""^\s*(?:export\s+)?(?:default\s+)?(?:abstract\s+)?class\s+([A-Za-z_$][\w$]*)""", re.MULTILINE)
_JS_FUNC_RE = re.compile(
    r"""^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(""",
    re.MULTILINE,
)
_JS_ARROW_RE = re.compile(
    r"""^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>""",
    re.MULTILINE,
)
_JS_BRANCH_RE = re.compile(r"\b(if|else\s+if|for|while|case|catch)\b|\?\s*[^:]+\s*:|&&|\|\|")


def _line_number(source: str, index: int) -> int:
    return source.count("\n", 0, index) + 1


def _strip_js_comments_for_metrics(source: str) -> Tuple[int, int, int]:
    lines = source.splitlines()
    blank = 0
    comments = 0
    in_block = False
    for ln in lines:
        s = ln.strip()
        if not s:
            blank += 1
            continue
        if in_block:
            comments += 1
            if "*/" in s:
                in_block = False
            continue
        if s.startswith("/*"):
            comments += 1
            if "*/" not in s:
                in_block = True
            continue
        if s.startswith("//"):
            comments += 1
    loc = max(len(lines) - blank - comments, 0)
    return loc, blank, comments


def _parse_js_ts(path: str, source: str, language: str) -> ParsedFileResult:
    loc, blank, comments = _strip_js_comments_for_metrics(source)
    result = ParsedFileResult(
        path=path,
        language=language,
        supported=True,
        lines_of_code=loc,
        blank_lines=blank,
        comment_lines=comments,
    )

    for m in _JS_IMPORT_RE.finditer(source):
        mod = m.group("mod")
        clause = (m.group("clause") or "").strip()
        names = [t.strip() for t in re.split(r"[,{}]", clause) if t.strip() and t.strip() != "as"]
        result.imports.append(
            ParsedImport(
                raw_module=mod,
                imported_names=names[:12],
                is_relative=mod.startswith("."),
                relative_level=0,
                line=_line_number(source, m.start()),
                kind="es_import",
            )
        )

    for m in _JS_EXPORT_FROM_RE.finditer(source):
        mod = m.group("mod")
        result.imports.append(
            ParsedImport(
                raw_module=mod,
                imported_names=["*"],
                is_relative=mod.startswith("."),
                relative_level=0,
                line=_line_number(source, m.start()),
                kind="export_from",
            )
        )

    for m in _JS_REQUIRE_RE.finditer(source):
        mod = m.group("mod")
        result.imports.append(
            ParsedImport(
                raw_module=mod,
                imported_names=[],
                is_relative=mod.startswith("."),
                relative_level=0,
                line=_line_number(source, m.start()),
                kind="require",
            )
        )

    seen_entities = set()
    for m in _JS_CLASS_RE.finditer(source):
        name = m.group(1)
        ln = _line_number(source, m.start())
        if ("class", name) not in seen_entities:
            seen_entities.add(("class", name))
            result.entities.append(
                ParsedEntity(
                    entity_type="class",
                    name=name,
                    qualified_name=name,
                    start_line=ln,
                    end_line=ln,
                    complexity=1,
                )
            )
            if "export" in m.group(0):
                result.exports.append(name)

    for regex in (_JS_FUNC_RE, _JS_ARROW_RE):
        for m in regex.finditer(source):
            name = m.group(1)
            ln = _line_number(source, m.start())
            if ("function", name) not in seen_entities:
                seen_entities.add(("function", name))
                result.entities.append(
                    ParsedEntity(
                        entity_type="function",
                        name=name,
                        qualified_name=name,
                        start_line=ln,
                        end_line=ln,
                        complexity=1,
                    )
                )
                if "export" in m.group(0):
                    result.exports.append(name)

    result.cyclomatic_complexity = 1 + len(_JS_BRANCH_RE.findall(source))
    return result


def parse_source_content(path: str, language: str, source: str) -> ParsedFileResult:
    """Parse a single source file deterministically without executing it."""
    if language == "Python":
        return _parse_python(path, source)
    if language in ("JavaScript", "TypeScript"):
        return _parse_js_ts(path, source, language)

    lines = source.splitlines()
    blank = sum(1 for ln in lines if not ln.strip())
    return ParsedFileResult(
        path=path,
        language=language,
        supported=False,
        lines_of_code=max(len(lines) - blank, 0),
        blank_lines=blank,
        comment_lines=0,
        cyclomatic_complexity=0,
    )


def resolve_import_to_repo_file(
    source_path: str,
    imp: ParsedImport,
    all_paths: set,
    py_module_index: Dict[str, str],
) -> Optional[str]:
    """Resolve a parsed import statement to an actual tracked repository file path."""
    import posixpath

    src_dir = posixpath.dirname(source_path)

    # Python resolution
    if source_path.endswith((".py", ".pyi")):
        if imp.is_relative:
            base_dir = src_dir
            for _ in range(max(imp.relative_level - 1, 0)):
                base_dir = posixpath.dirname(base_dir)
            parts = imp.raw_module.split(".") if imp.raw_module else []
            prefix = posixpath.join(base_dir, *parts) if parts else base_dir
            for candidate in (f"{prefix}.py", posixpath.join(prefix, "__init__.py")):
                norm = posixpath.normpath(candidate).lstrip("./")
                if norm in all_paths and norm != source_path:
                    return norm
            # Also try importing submodules listed in `from . import storage`
            for name in imp.imported_names:
                if name == "*":
                    continue
                for candidate in (
                    posixpath.join(prefix, f"{name}.py"),
                    posixpath.join(prefix, name, "__init__.py"),
                ):
                    norm = posixpath.normpath(candidate).lstrip("./")
                    if norm in all_paths and norm != source_path:
                        return norm
        else:
            raw = imp.raw_module
            if raw in py_module_index and py_module_index[raw] != source_path:
                return py_module_index[raw]
            # Try `from pkg import submodule`
            for name in imp.imported_names:
                if name == "*":
                    continue
                joined = f"{raw}.{name}" if raw else name
                if joined in py_module_index and py_module_index[joined] != source_path:
                    return py_module_index[joined]
            # Try trimming trailing symbol (`from pkg.mod import func` already matched raw)
            if "." in raw:
                parent_mod = raw.rsplit(".", 1)[0]
                if parent_mod in py_module_index and py_module_index[parent_mod] != source_path:
                    return py_module_index[parent_mod]
        return None

    # JS / TS resolution
    if imp.raw_module.startswith("."):
        base = posixpath.normpath(posixpath.join(src_dir, imp.raw_module))
        exts = ("", ".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs")
        for ext in exts:
            cand = (base + ext).lstrip("./")
            if cand in all_paths and cand != source_path:
                return cand
        for idx_ext in (".ts", ".tsx", ".js", ".jsx"):
            cand = posixpath.join(base, f"index{idx_ext}").lstrip("./")
            if cand in all_paths and cand != source_path:
                return cand
    elif imp.raw_module.startswith("@/"):
        # Common Next.js/TS path alias mapping to root or src/
        rel = imp.raw_module[2:]
        for root in ("", "src/", "frontend/"):
            base = f"{root}{rel}"
            for ext in ("", ".ts", ".tsx", ".js", ".jsx"):
                cand = base + ext
                if cand in all_paths and cand != source_path:
                    return cand
            for idx_ext in (".ts", ".tsx", ".js", ".jsx"):
                cand = posixpath.join(base, f"index{idx_ext}")
                if cand in all_paths and cand != source_path:
                    return cand
    return None


def build_python_module_index(paths: List[str]) -> Dict[str, str]:
    """Map dotted Python module names (including src/ layout) to repo file paths."""
    index: Dict[str, str] = {}
    for p in paths:
        if not p.endswith(".py"):
            continue
        norm = p.replace("\\", "/")
        stripped = norm[:-3]
        if stripped.endswith("/__init__"):
            mod = stripped[: -len("/__init__")].replace("/", ".")
        elif stripped == "__init__":
            continue
        else:
            mod = stripped.replace("/", ".")
        if mod:
            index[mod] = norm
            # Also register without leading src. or app. wrapper for clean imports
            parts = mod.split(".")
            if len(parts) > 1 and parts[0] in ("src", "lib", "backend"):
                index.setdefault(".".join(parts[1:]), norm)
    return index
