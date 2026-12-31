# GitScope Architecture

GitScope is implemented as a **modular monolith** to stay lightweight, deterministic, and easy to run locally on a 16 GB MacBook Air without microservices, Redis, Neo4j, or Docker.

## Layers

1. **Frontend (`frontend/`)** — Next.js App Router, React, TypeScript, Tailwind CSS, Cytoscape.js (interactive DAG/network graphs), Recharts (activity timelines).
2. **API (`backend/app/api/`)** — FastAPI routers with Pydantic schemas, validation, and explicit `501 Not Implemented` responses for planned future graph types.
3. **Services (`backend/app/services/`)** — Business logic orchestrating ingestion, persistence, overview aggregation, and graph layout.
4. **Analysis Engine (`backend/app/analysis_engine/`)** — Deterministic, read-only analyzers:
   - `git_analyzer/` (Phase 1 — active)
   - `source_parser/`, `dependency_analyzer/`, `coupling_analyzer/`, `complexity_analyzer/`, `impact_analyzer/` (Phase 2)
   - `evolution_analyzer/` (Phase 3)
   - `learning_engine/` (Phase 4)
   - `contributor_analyzer/`, `ownership_analyzer/` (Phase 5)
5. **Database (`backend/app/database/`, `backend/app/models/`)** — SQLite with WAL mode and foreign key enforcement enabled on every connection.

## Phase 1 Data Flow

```text
User enters local path
  → POST /api/repositories/import
  → validate_local_repository() (safe read-only git rev-parse)
  → analyze_local_repository() (branches, tags, ls-tree, log --topo-order --numstat + --name-status)
  → _persist_analysis() (SQLite transaction)
  → Dashboard (/repos/[id]) & Commit History Graph (/repos/[id]/history)
```

## Evidence Classification

- **Confirmed:** Direct Git parent-child commit DAG edges, file change entries, branch/tag refs, and (in Phase 2) AST/Tree-sitter imports.
- **Inferred / Statistical (Phase 2+):** Historical co-change coupling computed from shared commits — never labeled as static code dependencies.
