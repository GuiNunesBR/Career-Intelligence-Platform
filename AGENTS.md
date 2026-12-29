# AGENTS.md — Career Lake

Operational guide and engineering standards for contributing to this repository.

## 1. Domain Principles
Career Lake treats the user's structured professional history as the single source of truth. Every generated document (CV, cover letter, fit analysis) is an auditable projection of that history.

Non-negotiable domain rules:
1. **Evidence grounding (no hallucination):** no experience, project, skill, or metric may be persisted in generated outputs unless backed by the authenticated user's Career Lake records.
2. **Strict multi-tenant isolation:** every read, write, and delete must be scoped by `req.user.id` derived from the server-validated session token. Never trust `userId` sent in request bodies or query strings.
3. **Explicit failures over fake fallbacks:** model failures (timeout, quota, invalid output) must raise a typed `AIError`, never fabricate plausible scores or claims.

## 2. Repository Layout
- `server/` — Express API, middlewares, services, SQLite repositories, background worker, and scheduler.
- `server/db/` — Drizzle schema (`schema.ts`), SQL migrations (`migrations/`), and libSQL connection (`index.ts`).
- `src/` — React 19 + TypeScript + Tailwind CSS v4 single-page app.
- `src/shared/` — Domain types and pure shared logic (`fitScore.ts`, `searchPlan.ts`, `text.ts`).
- `tests/` — Integration, security, grounding, search, and PDF round-trip test suites (`npm test`).
- `server/repositories/__tests__/` — SQLite constraint and tenant isolation tests (Vitest).
- `docs/` — Technical documentation (keep aligned with code changes).

## 3. Git Workflow & Pull Requests
- **Never push directly to `main`.** All changes (code, docs, configuration) must be developed on a dedicated feature branch and merged via Pull Request into `main`.
- **Branch naming:** `<type>/<short-scope>` — e.g. `fix/applications-contract`, `feat/lake-profile-editor`, `refactor/split-routes`, `docs/governance-and-roadmap`.
- **Commit style:** Conventional Commits (`feat:`, `fix:`, `refactor:`, `test:`, `docs:`, `chore:`), concise and descriptive.
- **Small, independent PRs:** keep each PR focused on a single testable deliverable from `ROADMAP.md`, with regression tests and updated documentation when applicable.
- **Clean commit and doc hygiene:**
  - Never include `Co-Authored-By:` trailers in commit messages.
  - Never mention external tooling or automated assistants in commits, PR descriptions, code comments, or documentation.

## 4. Build, Lint & Test Verification
Run the full CI verification gate locally before opening or updating any Pull Request:

```bash
# 1. Apply migrations against a throwaway database (never touch ./sqlite.db)
SQLITE_URL=file:./ci-sqlite.db npm run db:migrate

# 2. Strict TypeScript check
npm run lint

# 3. Repository constraints and tenant isolation tests (Vitest)
SQLITE_URL=file:./ci-sqlite.db npx vitest run server/repositories/__tests__/sqlite.repositories.test.ts

# 4. Full integration, auth, grounding, job search, and ATS PDF round-trip suite
#    (uses ./sqlite.test.db; set PUPPETEER_EXECUTABLE_PATH if using a system Chrome binary)
npm test

# 5. Production build (frontend dist/ and backend server.js)
npm run build
```

Remove throwaway database files (`ci-sqlite.db*`, `sqlite.test.db*`, `test-sqlite.db*`) before committing and verify no secrets (`.env`, `*.db`) are staged.

## 5. Coding & Architecture Standards
- **Strict TypeScript:** `strict: true`, `noUnusedLocals: true`, `noUnusedParameters: true`. Avoid `any` in new code; use shared types from `src/shared/types.ts` and Zod schemas.
- **ESM relative imports:** keep `.js` extensions on relative imports across `server/` and `src/` so Node ESM, `tsx`, and `esbuild` stay compatible.
- **Backend layering:**
  - Routes (`server/routes*.ts`): authentication, rate limiting, `validateBody(ZodSchema)`, service call, and HTTP response. Always forward errors via `next(err)` to the central `errorHandler` (never leak `String(err)`).
  - Services (`server/services/`): business rules, ownership checks, and AI grounding.
  - Repositories (`server/repositories/`): SQLite queries via Drizzle always scoped by `userId`.
- **Input and AI output validation:**
  - Every mutating endpoint (`POST`, `PUT`, `PATCH`) must validate input with `validateBody(...)` using schemas in `server/validation/schemas.ts`.
  - Every structured LLM response must pass Zod validation (`server/validation/ai_schemas.ts`) and grounding checks before persistence.
- **Security:**
  - Never log tokens, `Authorization` headers, passwords, `passwordHash`, or `GEMINI_API_KEY`.
  - Never expose `passwordHash`, SQL errors, or stack traces in HTTP responses.
  - Preserve security headers (CSP, `X-Frame-Options: DENY`, `nosniff`, HSTS in production) and rate limiters (`authRateLimiter`, `aiRateLimiter`, `renderRateLimiter`).
  - Use `crypto.randomUUID()` or `crypto.randomBytes()` for new IDs and tokens rather than `Date.now()` or `Math.random()`.
- **Database:**
  - Maintain `PRAGMA foreign_keys = ON` and composite foreign keys `(user_id, id)` for tenant isolation.
  - Any schema addition must be idempotent for both fresh and existing SQLite databases and covered by tests.
- **Testing:**
  - Every bug fix requires a regression test that fails without the fix.
  - Every new authenticated endpoint requires tests verifying unauthenticated rejection (`401`) and cross-user isolation (`404`/no data leak).
  - Tests must never call live external APIs (Gemini or LinkedIn); use dependency injection or mocks.
