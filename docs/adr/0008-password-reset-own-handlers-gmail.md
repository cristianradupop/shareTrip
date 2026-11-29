# 0008 Password reset: own handlers, Gmail SMTP

Status: accepted 2026-11-29 · Source: specs/forgot-password

## Context

Users who forget their password need a way back in. Better Auth ships reset endpoints, but the project allowlists only four Better Auth paths and every account change must be audited in the same transaction (as for `POST /api/profile/password`). Hosting must stay free, so no paid mail service.

## Decision

- Reset is our own set of handlers: `POST /api/password/forgot`, `/check`, `/reset`. Better Auth's reset endpoints stay closed (404 through `auth-paths.ts`).
- The token is random, stored only as a hash in Better Auth's `verification` table, valid for 1 hour, single use.
- `/api/password/forgot` answers the same whether or not the account exists, and is limited per IP and per hashed email in `rate_limit` (pruned by `pruneAnalytics`); an over-limit request is silently not mailed.
- `/api/password/reset` sets the password, writes the `account.password_reset` audit event in the same transaction and revokes all of the user's sessions.
- Mail is sent by `server-app/src/lib/mailer.ts` over Gmail SMTP (`SMTP_USER`, `SMTP_PASS` = app password), which is free.

## Consequences

- The privacy page lists Google (Gmail) as a processor and the new counters.
- Gmail has a daily sending cap and the sender is a personal account: fine for a course demo, not for production.
- A copy of each reset email stays in the sender Gmail's Sent folder (the address and a link valid for up to 1 hour).
- `@demo.test` accounts cannot receive mail; the demo needs an account with a real inbox.
- The two Vercel projects need `SMTP_USER` / `SMTP_PASS` on server-app, then a Redeploy.
