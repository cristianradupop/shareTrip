# Production readiness checklist: ShareTrip

Status on 2026-12-08, after branch `chore/production-readiness`. Live: https://www.sharetrip.win

## Infrastructure
- [x] **Frontend online:** Vercel project `server-admin`, auto-deploy from `main`, region fra1.
- [x] **Backend API online:** Vercel project `server-app`; the browser reaches it on the same domain through the `/api/*` rewrite.
- [x] **Database configured:** Supabase Postgres; schema only through reviewed Drizzle migrations, applied by `.github/workflows/migrate.yml`.
- [x] **HTTPS:** HTTP answers 308 to HTTPS; HSTS 2 years; certificates by Vercel.

## Configuration
- [x] **Environment variables:** in Vercel and `server-app/.env.local`; every one listed in `server-app/.env.example`. The build refuses to run on Vercel without `SERVER_APP_URL`.
- [x] **No secrets in the repository:** `.env*` ignored except `.env.example`; a scan of tracked files found none; GitHub secrets live in the `production` environment.
- [~] **Test data separate from real data:** demo accounts are marked (`@demo.test`, created only by seed scripts) but share the live database. Rule and plan in `docs/runbook-restore-rollback.md` (security audit L3).

## Security
- [x] **Authentication verified:** Better Auth, passwords >= 10 chars, DB-backed rate limits, only 4 Better Auth endpoints open, own audited password change and reset.
- [x] **Authorization verified:** all 47 API handlers audited; session and ownership checked server-side in every handler (`specs/production-readiness/security-audit.md`, area 2).
- [x] **Input validation:** zod on every body, parameterised SQL, upload type by file signature, size limits.
- [n/a] **AI rate limiting:** the app calls no AI service. Rate limits exist on login, sign-up, password reset, contact, chat and analytics.
- [x] **Security audit done:** `specs/production-readiness/security-audit.md`: 0 Critical, 0 High, 1 Medium (fixed: security headers), 3 Low.

## Operations
- [x] **Application logs:** Vercel runtime logs (no personal data: `errorSummary`); business events in the append-only `audit_events` table, visible in `/admin`.
- [x] **Health check:** `/api/health` (app up) and `/api/health/db` (database answers, else 503); both checked after every deploy by `.github/workflows/deploy-smoke.yml`.
- [x] **Backup:** `.github/workflows/backup.yml`, daily, encrypted `pg_dump`, kept 30 days. Needs the `BACKUP_PASSPHRASE` secret.
- [x] **Restore and rollback procedure:** `docs/runbook-restore-rollback.md` (Vercel Instant Rollback, git revert, restore tested locally first).

## Product
- [x] **Main flow tested end-to-end:** Playwright smoke in CI on every PR, unit tests, post-deploy smoke on the live site.
- [x] **Errors handled in the UI:** form errors on every form; translated 404 page and error page (`app/not-found.tsx`, `app/error.tsx`, `app/global-error.tsx`).
- [x] **Usable from another device:** public URL, responsive layout with a mobile menu.
- [x] **Demo Day scenario works:** `docs/demo-day.md` (checks the day before, 12 steps, fallbacks, cleanup).
