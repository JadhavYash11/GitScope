# GitScope 2027 Roadmap

A lightweight plan of small, shippable milestones to keep momentum steady across 2027 without burning out. Each bullet is designed to be one focused commit.

## Q1 — Reliability, Auth & Developer Experience
- [x] Document `/login`, `/admin`, auth endpoints, and env vars in `README.md`
- [x] Add GitHub Actions CI for backend `pytest` and frontend typecheck/build
- [ ] Add `CONTRIBUTING.md` with local setup and PR conventions
- [ ] Add auth error-handling and edge-case tests (expired token, inactive user, duplicate username casing)
- [ ] Improve login/admin form validation and empty-state copy
- [ ] Add backend API pagination tests for commits and repositories

## Q2 — Analysis Engine Depth
- [ ] Expand JS/TS import resolution for path aliases (`@/` from `tsconfig.json`)
- [ ] Add Python relative import edge-case tests
- [ ] Surface unsupported file breakdown in the Overview workspace
- [ ] Add CSV export alongside JSON export in History Explorer
- [ ] Profile and optimize SQLite queries on larger repositories

## Q3 — UI Polish & Accessibility
- [ ] Keyboard shortcuts for navigating History, Graphs, and File Intelligence tabs
- [ ] Improve focus states and ARIA labels on interactive graph filters
- [ ] Add responsive layout checks for narrow laptop screens
- [ ] Refine empty/loading skeletons across Overview and Admin pages

## Q4 — Evolution & Learning Hub
- [ ] Add sharable deep-links for Snapshot A vs Snapshot B comparisons
- [ ] Expand glossary entries in the Learning Hub
- [ ] Add exportable Markdown summary report for a repository
- [ ] Tag `v1.1` release with changelog and updated benchmark stats

---

## Daily Habit Rule
Aim for **one meaningful commit per day** (15–30 minutes):
- Check off a small task above, fix a bug, add a test, or tighten docs.
- Run `pytest` or `npx tsc --noEmit` before pushing.
- Push to `main` with a verified commit email (`git config user.email`).
