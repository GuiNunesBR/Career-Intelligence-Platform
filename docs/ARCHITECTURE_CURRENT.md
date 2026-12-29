# Architecture Current State — Career Lake

## 1. Executive Summary
Career Lake is an evidence-first career intelligence platform built around a single invariant:
> The Career Lake is the source of truth; every CV, cover letter, and fit analysis is an auditable projection of verified user records onto a specific job posting.

## 2. System Architecture

```text
                    +------------------------+
                    |   React 19 / Vite 8    |
                    |  Tailwind v4 Frontend  |
                    +-----------+------------+
                                |  Authorization: Bearer <token>
                                v
                    +------------------------+
                    |  Security Headers (CSP)|
                    |  & Rate Limiters       |
                    +-----------+------------+
                                |
                                v
                    +------------------------+
                    |   Express 4 API        |
                    |   Structured Logger    |
                    +-----------+------------+
                                |
          +---------------------+---------------------+
          |                     |                     |
          v                     v                     v
   Auth Middleware        Service Layer        Zod Validation
  (SHA-256 Session)    (Grounding & Domain)    (HTTP & AI JSON)
          |                     |                     |
          |                     v                     |
          |            Repository Layer               |
          |            (Drizzle ORM)                  |
          |                     |                     |
          |                     v                     |
          |           SQLite / libSQL                 |
          |     (Composite Tenant FKs + Triggers)     |
          +---------------------+---------------------+
                                |
          +---------------------+---------------------+
          |                     |                     |
          v                     v                     v
   Gemini AI Provider    Puppeteer PDF/ATS     LinkedIn Public
  (Retry + Fallback)     (Render + pdf-parse)   Scraper (Cheerio)

      +--------------------------------------------------------+
      |                 Background Subsystem                   |
      |                                                        |
      |  AutomationScheduler (10s poll)                        |
      |         |                                              |
      |         v                                              |
      |  UserAutomation -> Deterministic Idempotency Key       |
      |         |                                              |
      |         v                                              |
      |  SQLite background_jobs Queue                          |
      |         |                                              |
      |         v                                              |
      |  Serial BackgroundWorker (3s poll, retries & logs)     |
      +--------------------------------------------------------+
```

## 3. Core Subsystems

1. **Identity & Session Security (`server/services/auth.service.ts`, `server/repositories/sqlite.user.repository.ts`)**:
   - `bcryptjs` password hashing (cost 12) with constant-time dummy comparison for unknown emails.
   - 256-bit CSPRNG session tokens (`sess_<base64url>`) stored in SQLite only as SHA-256 hashes (`token_hash`) with 7-day expiry and immediate logout revocation.
   - `SanitizedUser` strips `passwordHash` before returning user objects.

2. **SQLite / libSQL Multi-Tenant Persistence (`server/db/`, `server/repositories/`)**:
   - Single-file SQLite database via `@libsql/client` + Drizzle ORM (`SQLITE_URL` / `SQLITE_FILE`, default `file:./sqlite.db`).
   - Composite foreign keys `(user_id, id)` enforce tenant isolation at the database level, paired with `BEFORE DELETE` triggers for nullable references (`SET NULL`).

3. **AI Provider & Evidence Grounding (`server/ai-provider.ts`, `server/services/cv-grounding.service.ts`)**:
   - Structured JSON generation via `@google/genai` with configurable primary/fallback models (`GEMINI_MODEL`, `GEMINI_FALLBACK_MODEL`), timeouts, exponential backoff retries, and strict Zod output validation.
   - Deterministic fit scoring (`src/shared/fitScore.ts`) computed from the evidence matrix.
   - CV grounding verifies experience/evidence ownership and numeric claims against cited records, retrying once with violation feedback and discarding ungrounded statements.

4. **ATS PDF Rendering & Import (`server/services/cv-render.service.ts`, `server/services/pdf-extract.service.ts`)**:
   - Layout-aware PDF resume text extraction via `pdf-parse` with evidence grounding before merge into the Career Lake (`server/services/resume-import.service.ts`).
   - Single-column ATS-friendly HTML-to-PDF rendering via Puppeteer plus round-trip `atsCheck` reading back the generated PDF text layer.

5. **Prompt-Driven Job Search (`server/services/job-search.service.ts`, `server/services/job-scraper.service.ts`)**:
   - Converts plain-language job criteria into an editable `SearchPlan`, queries LinkedIn public guest endpoints with request budgets/backoff, applies deterministic deduplication and title/repost filtering, screens postings with quoted rule evidence, and ranks candidates against the user's Career Lake.

6. **Background Queue & Automations (`server/worker.ts`, `server/scheduler/scheduler.ts`)**:
   - Persistent `background_jobs` queue in SQLite supporting `queued`, `running`, `completed`, `failed`, and `cancelled` states, deterministic `idempotency_key` deduplication, and retries.
   - `AutomationScheduler` evaluates enabled `user_automations` and enqueues jobs into the queue.
