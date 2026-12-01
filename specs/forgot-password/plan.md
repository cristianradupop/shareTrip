# Plan: Forgot password (reset by email)

Spec: [spec.md](spec.md) · Status: approved 2026-11-29

## Approach
We write our own handlers in server-app (`POST /api/password/forgot`, `/api/password/check`, `/api/password/reset`) and leave Better Auth's reset endpoints closed, so the allowlist stays at 4 paths. Tokens are 32 random bytes (base64url, 43 chars). Only their SHA-256 goes into `verification`, as identifier `password-reset:<sha256hex>` with value = userId and expiresAt = now + 1 h, so no migration is needed. The forgot handler does the same work for every email (origin and JSON checks, parse, the IP limit then the email limit, which are DB upserts) and answers `{ok:true}` right away. The user lookup, token insert and Gmail send (nodemailer, awaited, with timeouts) run in `after()` from `next/server` (it exists in 16.4.6 and uses `waitUntil` on Vercel), so response time and status never depend on whether the account exists. The reset runs in one transaction: `DELETE … RETURNING` on the live token (single use even under concurrency), update the credential password, delete all of the user's sessions and reset tokens, record `account.password_reset`.

## Options considered
- Better Auth flow (`sendResetPassword`, open `/request-password-reset` + `/reset-password`): least code, but it adds 2–3 allowlisted paths, stores the raw token, its GET callback consumes nothing but redirects with the token, and the audit event would go in `onPasswordReset`, outside the password-update transaction, which breaks the CLAUDE.md rule. Rejected.
- Own handlers + hashed token (chosen): more code, but the audit is atomic, a DB leak exposes no usable token, and it reuses our origin/JSON/limiter patterns.
- Uniform timing by padding to a fixed delay instead of `after()`: breaks when SMTP is slow and makes every request slower. Rejected.

## Risks and assumptions
- ADR impact: no conflict with ADR 0002 (Gmail SMTP is free). The ADR 0006 rule "new processor → /privacy" is applied in T6. New ADR 0008 records "own reset handlers + Gmail SMTP". The CLAUDE.md Auth line "a new auth feature must add its path there" is satisfied by "or is our own handler". T6 proposes a one-line CLAUDE.md note and the human approves it.
- Unverified: the nodemailer version (not installed; the coder pins the current exact version plus `@types/nodemailer`, as the repo pins deps); that the Next 16 bundler needs no `serverExternalPackages` entry; that Vercel allows outbound SMTP on port 465 (believed yes, proved only by the human's real send).
- Users whose email doesn't receive mail (`@demo.test`) get nothing; a banned user can reset, but the ban still blocks sign-in (no special case).
- The email limiter key is `reset-email|<sha256(lowercased email)>`, so no raw address goes into `rate_limit`. The IP key is `<ip|unknown>|/password/forgot`. Both are pruned by `pruneAnalytics` (any row idle > 24 h, whatever its key).
- No timing-safe compare is needed: the lookup is an equality on the SHA-256 in the DB, so a guess's timing reveals nothing about the stored token.
- The reset link base is `new URL(BETTER_AUTH_URL).origin`, never the request Host (no host-header injection). If `BETTER_AUTH_URL` is missing, mail counts as "not configured".
- `/reset-password` sets `metadata.referrer = "no-referrer"`. Analytics records only the pathname, so the token never reaches analytics; the token travels in POST bodies, never in API URLs.
- Learnings that apply:
  - mock `@/db/client` in every new test;
  - every new mutating POST gets `checkSameOrigin`;
  - no JS `Date` in a raw `sql` template: use `lt`/`gt` operators on `verification.expiresAt`;
  - run the new SQL once on the local `tripshare` Postgres (UTC) before gate 2;
  - never log the error object, address or token: `errorSummary` only;
  - the "Passwords do not match" check uses `useWatch`, with the zod refine as backstop;
  - don't assert exact `state.inserts`/`updates` counts;
  - in e2e, assert only paths that fail before DB access;
  - local rate-limit tests write the key `0000:…:0000|/password/forgot`: delete it afterwards;
  - a Vercel env change needs a UI Redeploy.
- Shared identifiers. Each is exported once and imported by every task and test that uses it.
  - Audit action: `"account.password_reset"`, label `"Password reset"`.
  - Validators (`server-app/src/lib/validators.ts`, re-exported by shared):
    - `forgotPasswordSchema {email}`;
    - `resetTokenSchema` (`/^[A-Za-z0-9_-]{43}$/`, message `RESET_LINK_INVALID`);
    - `resetPasswordFormSchema {newPassword, confirmPassword}`;
    - `resetPasswordSchema {token, newPassword, confirmPassword}` (both built from one plain fields object, then refined, because zod 4 can't extend a refined object);
    - types `ForgotPasswordInput`, `ResetPasswordFormInput`.
  - Message constants: `RESET_LINK_INVALID = "This link is invalid or has expired"`, `RESET_REQUEST_SENT = "If an account exists for this email, we sent a reset link"`, `PASSWORD_RESET_DONE = "Password changed, please sign in"`.
  - Responses:
    - forgot: always 200 `{ok:true}`; 400 bad email; 403; 415.
    - check: 200 `{ok:true, valid:boolean}` (a malformed token gives `valid:false`).
    - reset: 200 `{ok:true}`; 400 `{ok:false,error}` (rule message or `RESET_LINK_INVALID`); 403; 415; 500.
  - Modules:
    - `lib/reset-token.ts`: `newResetToken()`, `hashResetToken(t)`, `resetIdentifier(hash)`, `RESET_TOKEN_TTL_MS=3_600_000`, `resetLink(token)`.
    - `lib/reset-limit.ts`: `RESET_IP_LIMIT_MAX=10`, `RESET_EMAIL_LIMIT_MAX=3`, `RESET_LIMIT_WINDOW_SECONDS=3600`, `resetIpKey(ip)`, `resetEmailKey(email)`, `consumeResetAttempt(req, email, now?) => Promise<boolean>`.
    - `lib/mailer.ts`: `mailConfigured()`, `sendMail({to,subject,text,html})`.
    - `lib/reset-email.ts`: `buildResetEmail({name,url}) => {subject,text,html}`.
    - `lib/password-reset.ts`: `deliverResetLink(email)`.
    - `data/password-reset.ts`: `findUserByEmail`, `storeResetToken(userId, hash, expiresAt)`, `pruneExpiredResetTokens(now)`, `isResetTokenValid(hash)`, `resetPasswordWithToken(hash, passwordHash) => Promise<{id,name,email}|null>`.
  - Env vars: `SMTP_USER`, `SMTP_PASS` (whitespace stripped; host `smtp.gmail.com`:465, secure, from `"TripTogether" <SMTP_USER>`).
  - Login notice: `/login?reset=1`.

## Tasks
- [x] T1 Vocabulary and validators.
  - Files: `server-app/src/shared/audit.ts`, `server-admin/src/lib/audit-format.ts`, `server-app/src/lib/validators.ts`, plus tests `server-app/src/lib/audit.test.ts`, `server-admin/src/lib/audit-format.test.ts`, `server-app/src/lib/validators.test.ts`.
  - Tests: category "account" and label "Password reset"; a weak or mismatched password is refused; a 43-char token passes and anything else fails with `RESET_LINK_INVALID`.
  - Done when: `pnpm check` passes.
- [x] T2 Token, limiter, email body, mailer.
  - Files: the 4 lib modules above, `server-app/package.json` (nodemailer, @types/nodemailer), `server-app/.env.example` (SMTP section with Gmail app-password steps).
  - Tests:
    - `reset-token.test.ts`: 43-char base64url, 64-hex deterministic hash, link built from the `BETTER_AUTH_URL` origin;
    - `reset-limit.test.ts`: no raw email in the key, case-insensitive; 4th email / 11th IP attempt denied, using the fake upsert row;
    - `reset-email.test.ts`: greeting with the escaped name, button + plain link, "The link expires in 1 hour", "If you didn't ask for this, ignore this email";
    - `mailConfigured` is false without the env vars.
  - Done when: the tests pass and no transport is created in tests.
- [x] T3 Data layer.
  - Files: `server-app/src/data/password-reset.ts`, `server-app/src/data/password-reset.test.ts`.
  - Tests: the reset deletes the verification row, sets the account password to the hash, deletes from `session` and the user's other reset tokens, and inserts an audit event `account.password_reset` with actor role holder and no password text; an empty `DELETE … RETURNING` returns null with no update and no audit.
  - Done when: the tests pass; queries use drizzle operators only.
- [x] T4 Handlers.
  - Files: `server-app/src/app/api/password/{forgot,check,reset}/route.ts`, `server-app/src/lib/password-reset.ts`, tests `server-app/src/test/api/password-forgot.test.ts`, `password-reset.test.ts`, rows in `hardening.test.ts`, `server-app/src/lib/auth-paths.test.ts` (`/request-password-reset`, `/reset-password`, `/forget-password` stay refused).
  - Tests (mock `next/server` `after` to collect callbacks):
    - forgot: same 200 body for known and unknown emails and over either limit (then `after` is not scheduled);
    - `deliverResetLink`: no config gives one log line without email or token; an unknown email sends nothing; a known one stores the SHA-256 of the token that is in the mailed link;
    - reset: 400 rule messages, 400 `RESET_LINK_INVALID` on null, data called with sha256 + `hashed:<new>`, 500 log without secrets;
    - check: returns valid or invalid.
  - Done when: `pnpm test` is green.
- [x] T5 UI.
  - Files:
    - `server-admin/src/app/(auth)/forgot-password/page.tsx`, `server-admin/src/app/(auth)/reset-password/page.tsx` (await `searchParams`; `apiFetch` POST check with a JSON content-type; a missing or malformed token shows the invalid view with no API call);
    - `server-admin/src/components/auth/{forgot-password-form,reset-password-form}.tsx` (PasswordInput ×2, `useWatch` mismatch; `RESET_LINK_INVALID` switches to the invalid view; on ok, `window.location.assign("/login?reset=1")`);
    - `login-form.tsx` (a "Forgot password?" link);
    - `login/page.tsx` (`reset === "1"` shows the `PASSWORD_RESET_DONE` notice).
  - Tests: e2e in `e2e/smoke.spec.ts`:
    - `/forgot-password` renders and `/reset-password` with no token shows `RESET_LINK_INVALID`;
    - `POST /api/password/forgot` and `/api/password/reset` with a foreign Origin return 403;
    - `POST /api/auth/request-password-reset` returns 404.
  - Done when: `pnpm build && pnpm e2e` is green.
- [x] T6 Docs.
  - Files: `server-admin/src/app/(main)/privacy/page.tsx` (Google Gmail as the email processor for reset emails; password-reset IP counters; hashed email counter; reset token stored as a hash for 1 h), `server-app/README.md` (3 endpoint rows), `README.md` (demo accounts can't receive mail; demo with a real inbox), `docs/adr/0008-password-reset-own-handlers-gmail.md`, and the proposed CLAUDE.md line (human OK).
  - Done when: the docs match the spec.
- [ ] T7 (human) Mail setup.
  - Steps: turn on Google Account 2-Step Verification; myaccount.google.com/apppasswords, create "TripTogether"; put `SMTP_USER=<gmail>` and `SMTP_PASS=<16 chars>` in `server-app/.env.local` and in Vercel server-app → Env Vars (Production + Preview); Redeploy in the Vercel UI.
  - Done when: a real email arrives.

## Verification
- `pnpm check`; `pnpm build && pnpm e2e`.
- Real SQL (learning): from `server-app/`, with `tsx --conditions=react-server`, run against the local `tripshare` DB: `storeResetToken`, `isResetTokenValid`, `pruneExpiredResetTokens`, and `resetPasswordWithToken` in a transaction that throws at the end, with throwaway ids.
  - Orchestrator note: this Mac has no local Postgres; run against the live DB with throwaway ids and a rolled-back transaction, deleting any row written outside it (docs/learnings.md).
- No secrets: `pnpm dev`, `/login` → Forgot password → submit: the neutral message shows and the server logs exactly one "mail is not configured" line. Then delete the local `…|/password/forgot` and `reset-email|…` rate_limit keys.
- After T7: request a reset for a real-inbox account and check the email content. Open the link (a scanner prefetch doesn't consume it). Set a new password; it lands on `/login?reset=1` with the notice; another browser's session is signed out; reusing the link shows invalid; the admin account history shows "Password reset". A 4th request within an hour sends no email.

## Open questions
- None blocking. The CLAUDE.md wording in T6 needs the human's approval.

## Run notes
- VERIFY SQL: no local Postgres on this Mac → ran store/valid/prune/single-use on the live DB with a throwaway user id; nothing left behind.
- REVIEW T4/T3: findUserByEmail looked up the raw input while emails are stored lowercase ("Alex@Gmail.com" got no mail) → fix round 1: lowercase in deliverResetLink + mixed-case test. Also: scrypt hash ran before the token check on a public endpoint (CPU burn) → check token first; nodemailer codes live on the error, not cause → errorSummary returns own E-codes; .env.example placeholders were non-empty (copy = "configured") → emptied.
- IMPLEMENT: Bash `git add` of server-app/.env.example is refused by the secrets deny rule → staged by the human or via a separate approved step.
- REVIEW final: /check had no 403/415 test and check/forgot let DB errors log the raw Drizzle error → fix round 2 (orchestrator, small): hardening row for /check, try/catch with errorSummary in both.
