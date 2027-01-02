<div align="center">

# GitScope

**Understand the story behind your code.**

A local-first, deterministic Git intelligence, code architecture visualization, software evolution analysis, and repository learning platform.

![Next.js](https://img.shields.io/badge/Next.js-15-0f172a?style=flat-square&logo=next.js)
![React](https://img.shields.io/badge/React-19-162235?style=flat-square&logo=react)
![TypeScript](https://img.shields.io/badge/TypeScript-5-2563eb?style=flat-square&logo=typescript)
![FastAPI](https://img.shields.io/badge/FastAPI-Python-0f766e?style=flat-square&logo=fastapi)
![SQLite](https://img.shields.io/badge/SQLite-WAL-334155?style=flat-square&logo=sqlite)
![Zero LLMs](https://img.shields.io/badge/AI%20%2F%20LLM-None%20(100%25%20Deterministic)-0f172a?style=flat-square)
![License](https://img.shields.io/badge/License-MIT-475569?style=flat-square)

</div>

---

## Why GitScope?

Developers normally investigate **Git history**, **code architecture**, and **software evolution** in completely separate tools. GitScope connects them inside one reproducible, local-first platform built around three core differentiators:

1. **Unified File Intelligence** — Connect a file's Git history, contributors, confirmed static dependencies, statistical co-change coupling, AST symbols, complexity, and potential change impact in one view.
2. **Historical Architecture Evolution** — Compare any two commits, tags, or branches directly from read-only Git objects to see how files, directories, dependencies, and symbols evolved.
3. **Guided Repository Learning** — A deterministic 6-stage Beginner Mode powered by the actual imported repository, paired with full technical depth in Developer Mode.

> **Non-negotiable principles:** Zero LLMs or model downloads · Never executes imported repository code · Every edge has traceable evidence · Runs comfortably on a 16 GB MacBook Air.

---

## System Architecture

```mermaid
flowchart TB
    subgraph Client["Frontend (Next.js 15 · React 19 · TypeScript)"]
        UI["Editorial Cinematic UI\nInstrument Serif + Inter"]
        CY["Cytoscape.js Graphs\n(DAG · Dependency · Coupling · Network)"]
        RC["Recharts Analytics\n(Timelines · Bar Charts)"]
        DA["Directory Activity\n(Treemap · Bars · Tree)"]
    end

    subgraph API["Backend Modular Monolith (FastAPI · Pydantic)"]
        R_REPO["/api/repositories"]
        R_HIST["/api/commits & /diff"]
        R_FILE["/api/files/{id}/intelligence"]
        R_GRAPH["/api/graphs/{type}"]
        R_EVO["/api/snapshots/compare"]
        R_LEARN["/api/learning-path"]
    end

    subgraph Engine["Deterministic Analysis Engine (Read-Only)"]
        GIT["Git Analyzer\n(native git CLI, shell=False)"]
        AST["Source Parser\n(Python AST + JS/TS lexer)"]
        DEP["Static Dependency\nAnalyzer"]
        CPL["Change Coupling\nAnalyzer"]
        EVO["Snapshot Evolution\nComparator"]
        LRN["Rule-Based\nLearning Engine"]
    end

    subgraph Storage["Local Persistence"]
        DB[("SQLite (WAL + FK)\nbackend/data/gitscope.db")]
        REPOS["Managed Clones / ZIPs\nbackend/data/repositories/"]
    end

    UI --> CY & RC & DA
    Client -->|"REST / JSON"| API
    API --> Engine
    GIT & AST & DEP & CPL & EVO & LRN --> DB
    R_REPO --> REPOS
```

---

## Data & Evidence Flow

GitScope strictly separates **confirmed** relationships (from Git's commit DAG and static source parsing) from **inferred / statistical** relationships (from historical co-change patterns). A file that changes alongside another file is never labeled as importing it.

```mermaid
flowchart LR
    A["Repository Input\n(Local · GitHub URL · ZIP)"] --> B["Validate Path & Read Git Objects\n(No code execution)"]
    B --> C["Extract History\n(Commits · Branches · Tags · Diffs)"]
    B --> D["Static Source Parsing\n(Python AST · JS/TS)"]

    C --> E["Confirmed Git DAG\n& File History"]
    C --> F["Statistical Change Coupling\n(Co-change Jaccard Ratio)"]
    D --> G["Confirmed Static\nDependencies & Symbols"]

    E & F & G --> H["SQLite Knowledge Store"]
    H --> I["Unified File Intelligence\n& Change Impact Explorer"]
    H --> J["Evolution Studio\n(Snapshot A vs Snapshot B)"]
    H --> K["6-Stage Learning Hub\n(Real Repo Evidence)"]
```

---

## Feature Matrix

| Workspace | Route | Key Capabilities |
| :--- | :--- | :--- |
| **Landing & Import** | `/` | Cinematic hero with video + fallback, Local path / GitHub HTTPS URL / ZIP archive import |
| **Overview** | `/repos/[id]` | Editorial KPI strip with contextual metric definitions, commit timeline, languages, health signals, entry points |
| **History Explorer** | `/repos/[id]/history` | **Commit Timeline** (default), **Branch Explorer** (real horizontal branch tracks), **Activity Explorer** (calendar heatmap + weekly/monthly charts), real **Unified Diff Viewer**, JSON export |
| **Graph Explorer** | `/repos/[id]/relationships` | Canvas-first (~85–90% width) with collapsible filters/details, adaptive zoom labels, fullscreen, isolate neighbors, **Static Dependencies**, **Change Coupling**, **Module Graph**, **Contributor Network**, **Directory Activity** (Treemap/Bars/Tree), **Hotspots**, **Code Ownership** |
| **File Intelligence** | `/repos/[id]/files` | Unified 7-tab view (Overview, History, Contributors, Dependencies, Co-Changes, Symbols, Impact), `?file=<path>` deep-linking, clickable cross-file navigation, symbol search |
| **Evolution Studio** | `/repos/[id]/evolution` | Earlier vs Later snapshot selector (commit/branch/tag), side-by-side color-coded diff, added/removed dependencies, directories & symbols, net line growth timeline |
| **Learning Hub** | `/repos/[id]/learning` | 6 deterministic chapters backed by real repo data, live deep-links to files/graphs/commits, knowledge checks, SQLite progress tracking, technical glossary |
| **Settings** | `/repos/[id]/settings` | Theme toggle (light/dark editorial), re-run analysis, remove repository, local-first privacy summary |
| **Authentication** | `/login` | Sign in or register an account backed by SQLite + signed tokens |
| **Admin Dashboard** | `/admin` | User overview, repo ownership counts, and user management (`admin` role) |

---

## Historical Snapshot Comparison Flow

```mermaid
sequenceDiagram
    actor User
    participant UI as Evolution Studio
    participant API as FastAPI Backend
    participant Git as Git Object Store (read-only)

    User->>UI: Select Snapshot A & Snapshot B
    UI->>API: POST /api/repositories/{id}/snapshots/compare
    API->>Git: git ls-tree & git show (ref A)
    API->>Git: git ls-tree & git show (ref B)
    API->>API: Parse AST / JS-TS & diff files, deps, symbols, CC
    API-->>UI: Structured delta + side-by-side node sets
    UI-->>User: Added (green) · Removed (red) · Modified (blue)
```

---

## Real-World Benchmark — Kalanjiyam (Django)

GitScope was verified against the open-source Django repository **Kalanjiyam** stored locally in SQLite:

| Metric | Value |
| :--- | ---: |
| Commits analyzed | `1,147` |
| Contributors | `21` |
| Tracked files (`HEAD`) | `641` |
| Supported files parsed (Python / JS / TS) | `376` |
| Unsupported / non-code files disclosed | `265` |
| Extracted symbols (classes, functions, methods) | `3,389` |
| Confirmed static dependency edges | `846` |
| Statistical co-change coupling pairs | `500` |

---

## Database Schema (Core Entities)

```mermaid
erDiagram
    REPOSITORIES ||--o{ COMMITS : contains
    REPOSITORIES ||--o{ CONTRIBUTORS : has
    REPOSITORIES ||--o{ BRANCHES : tracks
    REPOSITORIES ||--o{ TAGS : tracks
    REPOSITORIES ||--o{ FILES : contains
    REPOSITORIES ||--o{ RELATIONSHIPS : stores
    REPOSITORIES ||--o{ SNAPSHOTS : caches
    REPOSITORIES ||--o{ LEARNING_PROGRESS : records
    COMMITS ||--o{ FILE_CHANGES : records
    CONTRIBUTORS ||--o{ COMMITS : authors
    FILES ||--o{ FILE_CHANGES : modified_by
    FILES ||--o{ CODE_ENTITIES : defines
```

---

## Key API Endpoints

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Service health and version |
| `POST` | `/api/auth/register` | Register a new user account and return an access token |
| `POST` | `/api/auth/login` | Authenticate an existing user and return an access token |
| `GET` | `/api/auth/me` | Return the currently authenticated user profile |
| `GET` | `/api/admin/users` | List all users, active/admin counts, and repo counts (`admin` only) |
| `DELETE` | `/api/admin/users/{user_id}` | Delete a user account (`admin` only, cannot delete self) |
| `POST` | `/api/repositories/import` | Import a local Git repository |
| `POST` | `/api/repositories/import/github` | Clone and analyze an HTTPS GitHub repo |
| `POST` | `/api/repositories/import/zip` | Upload and safely analyze a `.zip` archive |
| `GET` | `/api/repositories/{id}/overview` | Aggregated dashboard metrics and timeline |
| `GET` | `/api/repositories/{id}/commits` | Paginated commits with search, author, type & date filters |
| `GET` | `/api/repositories/{id}/commits/{ref}/diff` | Read-only unified Git diff (commit or single file) |
| `GET` | `/api/repositories/{id}/branches-explorer` | Real Git branch tracks, tips, tags & divergence |
| `GET` | `/api/repositories/{id}/files/{file_id}/intelligence` | Unified File Intelligence payload |
| `GET` | `/api/repositories/{id}/graphs/{type}` | `commit-history`, `static-dependencies`, `change-coupling`, `module-dependencies`, `contributor-network` |
| `GET` | `/api/repositories/{id}/analytics` | Hotspots, code ownership & directory activity |
| `POST` | `/api/repositories/{id}/snapshots/compare` | Compare two commits, tags, or branches |
| `GET` | `/api/repositories/{id}/evolution` | Chronological net-line evolution timeline |
| `GET` | `/api/repositories/{id}/learning-path` | 6-stage deterministic learning journey |
| `POST` | `/api/repositories/{id}/learning-path/progress` | Save chapter completion state |

Interactive OpenAPI docs are available at `http://localhost:8000/docs` when the backend is running.

---

## Project Structure

```text
gitscope/
├── backend/
│   ├── app/
│   │   ├── main.py                # FastAPI entry point
│   │   ├── config.py              # Local data & SQLite configuration
│   │   ├── database/              # SQLAlchemy engine & session (WAL + FK)
│   │   ├── models/                # Relational ORM entities
│   │   ├── schemas/               # Pydantic schemas
│   │   ├── api/                   # REST route modules
│   │   ├── services/              # Repository, graph & intelligence services
│   │   ├── analysis_engine/       # git, source_parser, dependency, coupling, evolution, impact, learning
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

### 1. Start the Backend (FastAPI + SQLite)

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

### 2. Start the Frontend (Next.js)

In a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Open **`http://localhost:3000`** and import any local Git repository, GitHub HTTPS URL, or `.zip` archive.

### Environment Variables

Copy [`.env.example`](.env.example) to `.env` (or `backend/.env` and `frontend/.env.local`) to override defaults:

| Variable | Default | Description |
| :--- | :--- | :--- |
| `GITSCOPE_DATA_DIR` | OS user data dir | Persistent directory for SQLite DB and managed clones |
| `GITSCOPE_DATABASE_URL` | SQLite in `DATA_DIR` | Optional SQLAlchemy database URL override |
| `GITSCOPE_CORS_ORIGINS` | `http://localhost:3000,http://127.0.0.1:3000` | Allowed frontend origins (comma-separated) |
| `NEXT_PUBLIC_API_URL` | `http://localhost:8000` | Backend API base URL used by the frontend |
| `GITSCOPE_ADMIN_USERNAME` | `admin` | Initial admin username seeded on startup |
| `GITSCOPE_ADMIN_PASSWORD` | `change-me` | Initial admin password seeded on startup |
| `GITSCOPE_AUTH_SECRET` | Auto-generated in `DATA_DIR/.auth_secret` | Optional signing secret for auth tokens |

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
- Never executes imported repository scripts, installs dependencies, or runs build commands.
- Strict path validation and ZIP path-traversal protection (`100 MB` upload cap).
- All extracted metadata stays local in SQLite (`backend/data/gitscope.db`).

## License

MIT
