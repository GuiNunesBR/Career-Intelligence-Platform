# Authentication & Identity Hardening

## Current Implementation
Authentication is backed by SQLite (`users` and `sessions` tables) with server-side token validation:

- **Password Hashing**: `bcryptjs` with cost factor `12`. Unknown emails execute a dummy `bcrypt.compare` so login timing does not reveal account existence.
- **Session Tokens**: 256-bit cryptographically random tokens (`sess_<32 random bytes in base64url>`) returned once at login/registration.
- **Token Storage**: Only the SHA-256 hash (`token_hash`) is persisted in SQLite, so a database leak does not expose usable bearer tokens.
- **Expiration & Revocation**: Sessions expire after 7 days (`SESSION_TTL_MS`). Expired sessions are pruned on login and rejected/deleted on lookup; logout deletes the session immediately. `scripts/revoke-all-sessions.ts` revokes all active sessions.
- **Sanitization**: `SanitizedUser` strips `passwordHash` before returning user records.
- **Generic Login Errors**: Failed logins return `401 Unauthorized` with `INVALID_CREDENTIALS` / `Invalid credentials`.

## Endpoints
- `POST /api/auth/register`: Validates `email`, `name` (min 2 chars), and `password` (min 10 chars), normalizes email to lowercase, hashes password, creates user and initial session (`201 Created`).
- `POST /api/auth/login`: Validates email and password, checks bcrypt hash, issues session token (`200 OK`).
- `POST /api/auth/logout`: Requires valid Bearer token and deletes the session (`200 OK`).
- `GET /api/auth/me`: Validates Bearer token via `authMiddleware` and returns `{ user }` (`200 OK`).

## Rate Limiting & Client Transport
- `/api/auth/login` and `/api/auth/register` are protected by `authRateLimiter` (10 requests per 15 minutes per client IP).
- Production runs behind a reverse proxy with TLS termination (`trust proxy` configured via `TRUST_PROXY_HOPS`, default `1`).
- The SPA stores the session token in `localStorage` and sends `Authorization: Bearer <token>` on API calls; any `401` on an authenticated call clears the local session and returns to login.
