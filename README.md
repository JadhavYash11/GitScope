# GitScope

**Understand the story behind your code.**

GitScope is a local-first, deterministic Git intelligence, code architecture visualization, software evolution analysis, and repository learning platform — designed with a **Minimalist Editorial** interface (`Instrument Serif` + `Inter`).

- **Zero LLMs, AI models, or GPU requirements.**
- **Read-only static analysis.** Never executes imported repository code, hooks, or build scripts.
- **Evidence-backed.** Confirmed static imports and Git DAG edges are always clearly distinguished from statistical historical co-change coupling.
- **Lightweight modular monolith.** Next.js 15 + FastAPI + SQLite, built to run comfortably on a 16 GB MacBook Air.

---

## Core Features

### 1. Repository Ingestion
- **Local repository path** (read-only analysis; never modifies your working tree)
- **GitHub HTTPS URL** (managed local clone)
- **ZIP archive upload** (strict path-traversal protection, 100 MB safety limit)

### 2. Repository Overview (`/repos/[id]`)
- Editorial KPI strip (commits, contributors, tracked files, local branches, tags) with contextual metric definitions
- Commit activity timeline (Recharts area chart)
- Language breakdown, top directories, likely entry points, key contributors, recent commits
- Deterministic repository indicators (README present, test files detected — never executed)

### 3. History Explorer (`/repos/[id]/history`)
Three interactive modes with shared search, author, branch, commit-type, date-range filters, refresh, and JSON export:
- **Commit Timeline (Default)** — Spacious chronological feed grouped by Today, This week, This month, and Earlier months/years with progressive loading
- **Branch Explorer** — Real horizontal Git branch tracks (not synthetic layout lanes) showing branch tips, tags, merge commits, and divergence/common ancestors
- **Activity Explorer** — 16-week daily contribution calendar heatmap, weekly/monthly bar charts, and contributor activity breakdown
- **Contextual Commit Detail Panel** — Full hash (copyable), full message, author, timestamp, clickable parent commits, changed files, and a **real unified Git diff viewer**

### 4. Graph Explorer (`/repos/[id]/relationships`)
Spacious canvas-first layout (~85–90% viewport width when side panels are collapsed) with adaptive zoom labels, node/edge hover tooltips, fullscreen mode, **Isolate direct neighbors**, directory filter, and max-edge controls:
- **Static Dependency Graph** — Hierarchical layout by default; confirmed imports with directional arrows
- **Change Coupling Graph** — Force-directed layout; dashed edges for statistical co-change correlation
- **Module Dependency Graph** — Directory-level aggregation of confirmed static imports
- **Contributor Network Graph** — Authors linked by shared edited files
- **Directory Activity** — Treemap (with click-to-drill-down), horizontal bar chart, and expandable directory tree
- **Maintenance Hotspots** & **Code Ownership** tables

### 5. Unified File Intelligence (`/repos/[id]/files`)
Connects Git history with source-code architecture for any file (supports `?file=<path>` deep links):
- Overview metrics (LOC, cyclomatic complexity, symbols, imports, imported by, co-changes)
- File commit history & contributors
- Confirmed static dependencies (clickable cross-navigation)
- Statistical co-change partners (clickable cross-navigation)
- Searchable functions, classes, and methods with line ranges & complexity
- Categorized Change Impact Explorer (direct, reverse, historical co-change, same-module peers)

### 6. Evolution Studio (`/repos/[id]/evolution`)
- Select any two commits, tags, or branches as Earlier vs Later snapshots
- Read-only snapshot analysis via Git objects (`git ls-tree` / `git show`)
- Side-by-side color-coded architecture comparison (added, removed, modified, unchanged)
- Structured diffs for dependencies, directories, and symbols (functions & classes)
- Cumulative net line growth timeline chart

### 7. Learning Hub (`/repos/[id]/learning`)
- Deterministic 6-stage Beginner Mode powered by actual repository data (zero LLMs)
- Live deep-links from each chapter straight to real files, commits, graphs, and comparisons
- Interactive tasks, knowledge checks with explanations, persistent SQLite progress tracking, and a technical glossary

---

## Project Structure

```text
gitscope/
├── backend/
│   ├── app/
│   │   ├── main.py                # FastAPI app entry point
│   │   ├── config.py              # Local data & SQLite config
│   │   ├── database/              # SQLAlchemy engine & session (WAL + FK)
│   │   ├── models/                # Relational ORM entities
│   │   ├── schemas/               # Pydantic schemas
│   │   ├── api/                   # REST API routers
│   │   ├── services/              # Repository, graph & intelligence services
│   │   ├── analysis_engine/       # Deterministic AST, coupling, evolution & learning engines
│   │   └── tests/                 # Controlled-repo pytest suite
│   ├── pytest.ini
│   └── requirements.txt
├── frontend/
│   ├── app/                       # Next.js App Router pages
│   ├── components/                # Editorial UI, graphs, history, dashboard
│   ├── services/                  # Typed API client
│   ├── types/                     # TypeScript interfaces
│   └── lib/                       # Formatting utilities
├── docs/
│   └── architecture.md
└── README.md
```

---

## Quick Start

### 1. Backend (FastAPI + SQLite)

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

- Health check: `http://localhost:8000/api/health`
- OpenAPI docs: `http://localhost:8000/docs`

### 2. Frontend (Next.js)

In a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:3000` and import any local Git repository, GitHub HTTPS URL, or `.zip` archive.

### 3. Tests & Production Build

```bash
# Backend pytest suite
cd backend && .venv/bin/pytest

# Frontend TypeScript check + production build
cd frontend && npm run build
```

---

## Security Guarantees

- Uses subprocess argument arrays (`shell=False`) with `core.fsmonitor=false` and `core.pager=cat`.
- Never executes imported repository scripts, installs dependencies, or runs builds.
- Path validation & ZIP path-traversal protection.
- Local SQLite storage (`backend/data/gitscope.db`) with no external source-code uploads.

## License

MIT
