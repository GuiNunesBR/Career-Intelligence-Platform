# Roadmap — Career Lake

Each deliverable below is scoped as a small, independent, and testable Pull Request targeting `main`.

## Wave 0 — Governance & Documentation Baseline
- [ ] **PR-01: Repository governance (`AGENTS.md`, `ROADMAP.md`, and `docs/` sync)**
  - Add `AGENTS.md` and `ROADMAP.md`.
  - Align `docs/ARCHITECTURE_CURRENT.md`, `docs/AUTH.md`, `docs/SECURITY.md`, `docs/TESTING.md`, and `docs/AI_VALIDATION.md` with the current SQLite/libSQL architecture and security controls.

## Wave 1 — Critical Bug Fixes & Production Readiness (P0)
- [ ] **PR-02: Fix Applications API and UI contract (`/api/applications`)**
  - Align Zod schemas (`ApplicationCreateSchema`, `ApplicationStatusUpdateSchema`), `SqliteApplicationRepository`, `/api/stats`, `App.tsx`, and `ApplicationsView.tsx` on canonical field names (`jobTitle`), status values, default `notes`/`timeline`, and status-change `note` persistence.
  - Add HTTP integration tests for full application CRUD, status updates with notes, and cross-user isolation.
- [ ] **PR-03: Fix `BackgroundWorker` handlers and crash recovery**
  - Implement `fit_recalculation` (re-analyzes target `jobId`), map automation types (`nightly_fit_analysis`, `career_analysis`) cleanly to worker handlers, implement or reject unsupported job types explicitly (no silent no-op fallback), and recover stale `running` jobs on worker boot.
  - Add deterministic unit and integration tests for worker execution, failure handling, and recovery.
- [ ] **PR-04: Fix production deployment (`render.yaml`), Puppeteer runtime, and graceful shutdown**
  - Move `puppeteer` to `dependencies`, fix `render.yaml` build/cache configuration for Chrome and dev build tools, handle browser `disconnected` recovery in `cv-render.service.ts`, and close HTTP server, Puppeteer, worker, and scheduler cleanly on `SIGTERM`/`SIGINT`.
- [ ] **PR-05: Implement real timezone scheduling in `AutomationService` and `AutomationScheduler`**
  - Compute `nextRunAt` using `schedule.timezone` (via `Intl.DateTimeFormat`) instead of server local time, and derive `executionWindow` in the automation's timezone.
  - Add deterministic tests across multiple IANA timezones (`America/Sao_Paulo`, `UTC`, `America/New_York`) and day/week rollovers.

## Wave 2 — Core Product Completeness (P1)
- [ ] **PR-06: Full Career Lake editing (profile, contact, certifications, and records)**
  - Extend `CareerProfileUpdateSchema` to support `contact` and `certifications`; add `PUT /api/lake/:entity/:id` endpoints for editing experiences, projects, skills, and evidences.
  - Expose profile/contact/certification editing and inline record editing in `CareerLakeView`.
- [ ] **PR-07: Grounded Cover Letters and multi-mode CV versioning**
  - Add number/evidence grounding, job language detection, and proper 422/503 error mapping to `TailoringService.generateCoverLetter`.
  - Allow persisting and switching between `conservative`, `balanced`, and `aggressive` CV versions per job in `SqliteTailoringRepository` and `TailoringView`.
- [ ] **PR-08: UI for Automations, Background Job Queue, and Scheduled Search Agents**
  - Integrate an Automations & Queue view (cancel/retry jobs, create/toggle/trigger schedules) into navigation, removing dead `BackgroundJobsView.tsx` code.
  - Connect saved `search_agents` with non-manual frequency to `AutomationScheduler`.
- [ ] **PR-09: Saved job management and clean session reset in Frontend**
  - Expose job deletion (`DELETE /api/jobs/:id`) and improved job selection/filtering in the UI.
  - Clear `selectedJobId`, `currentAnalysis`, `currentCV`, `coverLetter`, and `importReport` on logout and session expiration.

## Wave 3 — Architecture, Security & Quality Hardening (P2)
- [ ] **PR-10: Split `server/routes.ts` by domain and harden route validation**
  - Extract modular routers (`auth`, `lake`, `jobs`, `tailoring`, `applications`, `worker`, `automations`, `search`).
  - Forward `GET /api/lake` errors to `errorHandler`, add `validateBody` to `POST /api/jobs/:jobId/cv`, and clean up inconsistent route aliases.
- [ ] **PR-11: Single source of truth for SQLite schema and versioned migrations**
  - Consolidate `sqlite-schema.ts`, `0000_sqlite_init.sql`, and `added-columns.ts` into versioned idempotent migrations tracked in a `_migrations` table.
- [ ] **PR-12: Dependency upgrades and `npm audit` remediation**
  - Upgrade `vitest`, `vite`, `multer`, `cheerio`, `puppeteer`, and `zod` to resolve critical and high advisories while preserving CI green status.
- [ ] **PR-13: Unify test runner on Vitest and add frontend unit coverage**
  - Migrate the custom `tests/runner.ts` suites to Vitest with isolated SQLite databases and add unit tests for `src/shared/*`, `src/lib/api.ts`, and core React views.
- [ ] **PR-14: Modularize `CareerLakeView.tsx` and `App.tsx`**
  - Extract focused subcomponents and domain hooks (`useAuth`, `useCareerLake`, `useJobWorkflow`) to improve maintainability.
