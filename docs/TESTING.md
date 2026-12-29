# Automated Testing Suite

## Overview
Career Lake runs two complementary test layers against isolated throwaway SQLite databases (never touching `./sqlite.db`):

1. **Repository & Database Constraint Suite (Vitest)**:
   - `server/repositories/__tests__/sqlite.repositories.test.ts`: tenant isolation, composite foreign keys, cascade/SET NULL triggers, and repository CRUD.
2. **Domain, Security, API & PDF Suites (`tests/runner.ts`)**:
   - `tests/auth.test.ts`: registration, bcrypt hashing, timing/generic errors, hashed tokens, expiration, and logout.
   - `tests/ownership.test.ts`: cross-user isolation across Career Lake, jobs, evidences, and automations.
   - `tests/ai_validation.test.ts`: Zod AI schemas, evidence ID grounding, and CV number/bullet anti-hallucination checks.
   - `tests/queue.test.ts`: queue states, deterministic idempotency keys, retries, and cancellation.
   - `tests/automation.test.ts`: schedule calculation, user isolation, toggling, and manual triggers.
   - `tests/integration_isolation.test.ts`: end-to-end HTTP isolation between User A and User B.
   - `tests/database_phase2.test.ts`: SQLite constraints, composite FKs, cascades, triggers, and idempotency.
   - `tests/api_integration.test.ts`: end-to-end HTTP route verification with SQLite.
   - `tests/job_search.test.ts`: prompt-driven search plan sanitization, title/repost filters, quoted rule checks, and fit verdicts.
   - `tests/cv_pdf.test.ts`: ATS CV HTML escaping, Puppeteer PDF rendering, and `pdf-parse` ATS round-trip verification.

## Running Tests Locally

```bash
# Repository & constraint tests (Vitest)
SQLITE_URL=file:./ci-sqlite.db npm run db:migrate
SQLITE_URL=file:./ci-sqlite.db npx vitest run server/repositories/__tests__/sqlite.repositories.test.ts

# Full integration & domain suite (uses ./sqlite.test.db automatically)
npm test
```

> If Puppeteer's bundled Chrome is not installed locally, run `npx puppeteer browsers install chrome` or pass `PUPPETEER_EXECUTABLE_PATH=/path/to/chrome`.

## CI Runtime Verification Gate

GitHub Actions (`.github/workflows/ci.yml`) runs on every push and pull request targeting `main` with Node.js 22 and `SQLITE_URL=file:./ci-sqlite.db`:

1. **Install:** `npm ci` + `npx puppeteer browsers install chrome`.
2. **Migrate:** `npm run db:migrate`.
3. **Type-check:** strict `npx tsc --noEmit --pretty false`.
4. **Repository tests:** `npx vitest run server/repositories/__tests__/sqlite.repositories.test.ts`.
5. **Integration tests:** `npm run test` (all 10 suites on throwaway `./sqlite.test.db`).
6. **Production build:** `npm run build` and check that `server.js` was emitted.
7. **Runtime gate:** boots `NODE_ENV=production PORT=3000 npm start` and verifies `GET /api/health` returns `{"status":"ok"}`, `Content-Security-Policy` is present, and `X-Powered-By` is absent.

### Reproducing the full gate locally

```bash
npm ci
export SQLITE_URL=file:./ci-sqlite.db
npm run db:migrate
npm run lint
npx vitest run server/repositories/__tests__/sqlite.repositories.test.ts
npm test
npm run build
NODE_ENV=production PORT=3000 npm start   # then: curl -i http://localhost:3000/api/health
```
