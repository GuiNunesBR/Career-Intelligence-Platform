# Security Controls

## 1. Zero-Trust Client Identity & Multi-Tenant Isolation
- Client requests cannot dictate or override `userId`.
- `authMiddleware` resolves `req.user` strictly from the SHA-256 hash of the `Authorization: Bearer <token>` header against SQLite `sessions`.
- Repositories scope queries by `userId` and SQLite enforces composite foreign keys `(user_id, id)` with `PRAGMA foreign_keys = ON`.
- Unauthorized or foreign-owned resource accesses return `401` or `404` without echoing internal details.

## 2. Password & Session Protection
- Passwords are hashed with `bcryptjs` (cost factor `12`) and minimum length of 10 characters on registration.
- Login uses a constant-time dummy hash comparison when the email does not exist.
- Session tokens are 256-bit CSPRNG values stored only as SHA-256 hashes in SQLite with a 7-day TTL and immediate revocation on logout.

## 3. Rate Limiting (`server/middleware/security.middleware.ts`)
Fixed-window in-memory rate limiters (single-instance; keyed by `user:<id>` on authenticated routes or `ip:<ip>` on public routes, with `Retry-After` headers):
- `authRateLimiter`: 10 requests / 15 minutes on `/api/auth/login` and `/api/auth/register`.
- `aiRateLimiter`: 40 requests / hour on LLM and scraping endpoints.
- `renderRateLimiter`: 30 requests / 10 minutes on Puppeteer PDF export and ATS check endpoints.

## 4. HTTP Security Headers
Applied to all responses via `securityHeaders` (with `x-powered-by` disabled):
- `Content-Security-Policy`: `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'`
- `X-Content-Type-Options: nosniff`
- `X-Frame-Options: DENY`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `Permissions-Policy: camera=(), microphone=(), geolocation=()`
- `Cross-Origin-Opener-Policy: same-origin`
- `X-XSS-Protection: 0`
- `Strict-Transport-Security: max-age=31536000; includeSubDomains` (production only)

## 5. Upload Limits, Logging & Error Handling
- JSON body size capped at `1mb`; CV PDF uploads capped at `5 MB` (single file, memory storage).
- Structured API logs (`[API] method=... path=... status=... duration=...ms userId=...`) omit tokens, passwords, and API keys.
- Central `errorHandler` returns standardized `{ error: { code, message } }` payloads and suppresses internal SQL errors or stack traces on unexpected `500` errors.
- CI runs `gitleaks` via `.github/workflows/secret-scan.yml` on every push and pull request to `main`.
