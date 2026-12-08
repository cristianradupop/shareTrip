# Security audit: ShareTrip before production

Date: 2026-12-08 · Scope: whole repository at `main` 98500ca (server-app, server-admin, CI, config) plus the live site's response headers.
Method: read-only. Every route handler under `server-app/src/app/api/` was checked for its guards; config, data layer, logging and storage were read; `pnpm audit --prod` was run; the tracked files were scanned for credentials; `https://www.sharetrip.win` was queried with `curl -I`. No file was modified during the audit, no secret value was read or printed.

**Summary:** no Critical or High findings. One Medium (missing browser security headers), three Low. The authentication, authorization, input validation and logging design is sound. The app uses no AI or LLM service, so areas 8 and 9 do not apply.

## Confirmed findings

### M1. Browser security headers are missing (Medium)
- **Description:** the site sends only `Strict-Transport-Security`. There is no `Content-Security-Policy`, `X-Frame-Options` / `frame-ancestors`, `X-Content-Type-Options`, `Referrer-Policy` (except on `/reset-password`) or `Permissions-Policy`.
- **Evidence:** `server-admin/next.config.ts` `headers()` sets only `Referrer-Policy` on `/reset-password`; `server-app/next.config.ts` sets none; `curl -sI https://www.sharetrip.win` returns `strict-transport-security` and no other security header.
- **Impact:** any site can load ShareTrip in an iframe (clickjacking: an attacker overlays the admin console's "delete user" or a trip's "leave" button). No second line of defence if an XSS bug is ever introduced. Browsers may MIME-sniff uploaded content.
- **Remediation:** add these headers to every response in `server-admin/next.config.ts`: `X-Frame-Options: DENY`, `Content-Security-Policy: frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`; add `nosniff` and `frame-ancestors 'none'` to server-app API responses too. A full script CSP (nonces) is not worth its risk for this app: Next inline scripts would need nonces on every page.
- **Verification test:** `curl -sI https://www.sharetrip.win | grep -iE "x-frame|content-security|nosniff|referrer|permissions"` shows all five; an HTML page on another origin with `<iframe src="https://www.sharetrip.win">` shows a blocked frame.

### L1. Moderate esbuild advisory in a dev-only dependency (Low)
- **Description:** `pnpm audit --prod` reports GHSA-67mh-4wv8-2f99 (esbuild <= 0.24.2: its dev server answers any website's requests).
- **Evidence:** path `better-auth > drizzle-kit > @esbuild-kit/esm-loader > @esbuild-kit/core-utils > esbuild`.
- **Impact:** only when someone runs esbuild's dev server locally, which this project never does; nothing of it runs in the Vercel functions. CI gates at `--audit-level=high`, so it does not block.
- **Remediation:** wait for the upstream bump (Dependabot runs weekly) or add a `pnpm.overrides` entry for `esbuild >= 0.25.0` once drizzle-kit is confirmed to work with it.
- **Verification test:** `pnpm audit --prod` reports 0 vulnerabilities.

### L2. Health check does not test the database (Low, operational)
- **Description:** `GET /api/health` always answers `{"status":"ok"}`.
- **Evidence:** `server-app/src/app/api/health/route.ts`.
- **Impact:** the post-deploy smoke test (`.github/workflows/deploy-smoke.yml`) reports green even when the database is down or a credential expired.
- **Remediation:** run `select 1` with a short timeout and answer 503 `{"status":"degraded","db":"down"}` on failure, without the error text.
- **Verification test:** unit test with the DB client mocked to throw expects 503 and no error message in the body.

### L3. Demo data and real users share one database (Low)
- **Description:** the seed scripts write fictional `@demo.test` users and trips into the live Supabase database.
- **Evidence:** `server-app/scripts/seed-demo.ts`, `README.md` ("Demo login").
- **Impact:** a mistaken seed or cleanup script could touch real accounts; demo accounts with a public, documented password exist in production.
- **Remediation:** keep every seed and cleanup script filtered on `@demo.test`; document this in the restore runbook; before a real public launch, move demo data to a second free Supabase project or delete it.
- **Verification test:** `select count(*) from "user" where email like '%@demo.test'` before and after a seed run changes only demo rows.

## Hypothetical risks (not exploitable today)

| Risk | Why it is not exploitable now | Watch for |
|---|---|---|
| `checkSameOrigin` accepts a request with no `Origin` header (`server-app/src/lib/api-auth.ts`) | Browsers always send `Origin` on cross-site POST/PATCH/DELETE, and the session cookie is `SameSite=Lax` | A future GET handler that changes data |
| Rate limits fall back to one shared bucket if `X-Forwarded-For` ever has several entries (`server-app/src/lib/auth.ts`, comment) | Vercel overwrites the header with the single real client IP (measured 2026-11-19) | Putting a CDN or proxy in front of Vercel |
| `/api/password/check` and `/api/password/reset` have no rate limit | Tokens are 32 random bytes (`server-app/src/lib/reset-token.ts`), stored hashed, with a TTL: guessing is infeasible | Shortening the token |
| Profile photos and trip covers are in a public bucket | File names are generated and unguessable; no sensitive images there (ID documents are in the private `id-documents` bucket with 60 s signed URLs) | Storing anything private in `profile-photos` |
| Account enumeration through sign-up ("email already used") | Usual trade-off for a sign-up form; `/api/password/forgot` already gives the same answer for every email | — |

## Area by area

1. **Authentication and sessions:** Better Auth, passwords >= 10 chars hashed by Better Auth, DB-backed rate limiting (works on serverless), only 4 Better Auth endpoints reachable (`server-app/src/lib/auth-paths.ts`), own audited password change and reset (all sessions revoked on reset). OK.
2. **Authorization:** all 47 handlers checked. Every non-public handler calls `requireApiUser` / `requireApiAdmin` first; admin routes all use `requireApiAdmin`; trip ownership is checked in SQL (`getOrganizerTripForEdit(id, user.id)`), the organizer id always comes from the session. Public reads (`feed`, `feed/*`, `trips/[id]` GET, `organizers/[id]`, `health`, `session`) return no email, phone, address or birth date; participants are shown only to signed-in users, as first name + last initial. OK.
3. **Secrets:** all in `server-app/.env.local` / Vercel env; `.gitignore` excludes `.env*` except `.env.example`; scan of tracked files found only localhost and placeholder connection strings in `research_notes/`. server-admin holds no secret. OK.
4. **Input validation and DB access:** zod validators on every body; Drizzle parameterised queries, no `sql.raw`; ids checked by pattern before any query; uploads typed by file signature, 2 MB limit; contact form body capped at 16 KB with a honeypot and an hourly per-IP limit. OK.
5. **Dependencies:** see L1; Dependabot weekly; CI runs `pnpm audit --prod --audit-level=high`.
6. **CORS and HTTPS:** no `Access-Control-*` header anywhere, so browsers apply same-origin; the browser sees one origin (server-admin rewrites `/api/*`). HTTP answers 308 to HTTPS, HSTS 2 years. Missing headers: M1.
7. **Personal data:** ID documents private, document number stored only as an HMAC; analytics store no raw IP/UA (daily-salted hash) and only with consent; `/privacy` documents cookies and fields; audit log records changes without passwords. OK; L3 applies.
8. **Prompt injection:** not applicable, no LLM is called.
9. **AI rate limiting and cost:** not applicable. The paid-like resources (Gmail SMTP, OCR CPU) are limited: sign-up 10/IP/hour, reset requests limited, contact hourly per IP.
10. **Logs:** every `console.*` in server code logs only `errorSummary(error)` (error name + code, `server-app/src/lib/safe-error.ts`), never the error message (Drizzle messages embed query params), addresses, tokens or message text. OK.

## Production security checklist (by priority)

1. [ ] Add browser security headers (M1).
2. [ ] Health check tests the database (L2).
3. [ ] Database backup runs on a schedule and a restore was tried once.
4. [ ] Restore and rollback runbook written.
5. [ ] Demo data kept filtered on `@demo.test`; plan to separate it before a real launch (L3).
6. [ ] Clear the esbuild advisory when upstream allows (L1).
7. [x] Every API handler checks the session and ownership.
8. [x] Secrets only in env, none in git.
9. [x] Input validated with zod, parameterised SQL, upload type by signature.
10. [x] Rate limits on login, sign-up, password reset, contact, chat, analytics.
11. [x] Logs carry no personal data.
12. [x] HTTPS with redirect and HSTS.
