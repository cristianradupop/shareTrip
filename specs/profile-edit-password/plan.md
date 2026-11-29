# Plan: Profile edit and password change

Spec: [spec.md](spec.md) · Status: approved 2026-11-29

## Approach
Add our own audited `POST /api/profile/password` in server-app instead of opening Better Auth's endpoint. The flow is: origin, session, JSON, zod, then a per-user DB limiter, then `ctx.password.verify` / `ctx.password.hash` from `auth.$context` (the same hasher `user-service.ts` uses). Then one transaction updates `account.password`, deletes the user's other `session` rows (same pattern as the ban route), clears the limiter key and records `account.password_changed`. `PATCH /api/profile` gains `birthDate`. In server-admin, one shared `ProfileCard` (view/edit) replaces both profile pages and `GenderForm`, and one shared `ChangePasswordForm` goes on `/organizer/settings` and on a new `/joiner/settings`. The header and sidebar avatars become links.

## Options considered
- Call `auth.api.changePassword({ revokeOtherSessions: true })` server-side. Rejected: it writes through Better Auth's adapter, outside our audit transaction. It also rotates the current session (new token and cookie) instead of keeping it, and its limiter is keyed by IP.
- Limiter that checks the count, then adds one only on failure. Rejected: parallel guesses race past the limit.
- **Chosen:** count every attempt atomically (upsert, like `chat-limit.ts`), return 429 when count > 5, and delete the key when a change succeeds. That equals "5 failed attempts per 15 min" and stays atomic.

## Risks and assumptions
- ADRs: no conflict. 0005: the handler is in server-app, the UI in server-admin. 0003: no migration, because `audit_events.action` is plain `text`. 0006: no new cookie or tracked field, `/privacy` stays as it is. 0007: no new list.
- Better Auth 1.7.25 `AuthContext.password` has `hash(pw)` and `verify({ password, hash })` (checked in `@better-auth/core` `types/context.d.mts`). The session cookie cache is not enabled, so deleting session rows takes effect at once.
- The auth allowlist stays at 4 paths. `auth-paths.test.ts` and `test/api/auth-route.test.ts` already pin `/change-password` → 404. Leave them as they are.
- `requireApiUser` gains `sessionId` on its ok branch (an addition, so other callers are unaffected). The test helper sessions already carry `session.id`.
- Hashing runs before the transaction, so it doesn't hold one of the 3 pool connections.
- Joiner zone: `joiner/profile-form.tsx` moves into the shared component, and the joiner nav gets a Settings link. Tell the colleague in the PR description.
- In-app check risk: server-app `.env.local` is the live DB. Changing alex's password revokes every other alex session (the colleague's too) and leaves audit rows, which can't be deleted. Replacing alex's photo deletes the old file from Storage.
- Learnings that apply:
  - mock `@/db/client`: every new test uses `test/helpers.ts` or its own fake, as `chat-limit.test.ts` does;
  - `checkSameOrigin` runs first in the new handler;
  - no exact counts on `state.inserts`/`state.updates`: assert the tables and payloads instead;
  - no JS `Date` in raw `sql`: the limiter passes `now` as `${now}::bigint`, as `chat-limit` does;
  - run new SQL against real Postgres on the local `tripshare` DB before gate 2;
  - rate-limit rows written by `pnpm dev`: delete the key `password|<userId>` after a 429 check;
  - e2e only asserts paths that fail before any DB access;
  - `pruneAnalytics` only matters for limiters keyed by raw IP; this one is keyed by user id, and its rows still get pruned after 24 h idle, well past the 15-minute window.

### Shared identifiers (all tasks and tests use these)
- `AUDIT_ACTIONS` gets `"account.password_changed"`; its admin label is `"Password changed"`. `buildEvent` is called with no `changedFields`.
- `validators.ts`:
  - `profileSchema` gets `birthDate: signUpSchema.shape.birthDate.optional()`.
  - New `changePasswordSchema = { currentPassword: string min 1 max 128 ("Enter your current password"), newPassword: signUpSchema.shape.password, confirmPassword: string }`.
  - Refine 1: confirmation ≠ new password → path `confirmPassword`, message `"Passwords do not match"`.
  - Refine 2: new password = current → path `newPassword`, message `"Choose a password different from the current one"`.
  - Type `ChangePasswordInput`.
  - New `signUpFormSchema = signUpSchema.extend({ confirmPassword: z.string() })` with a refine: confirmation ≠ password → path `confirmPassword`, message `"Passwords do not match"`. Type `SignUpFormInput`. Used only by the signup form (client); `/api/signup` keeps `signUpSchema` and never receives `confirmPassword`.
- `server-admin/src/components/password-input.tsx` exports `PasswordInput` (same props as `Input`, minus `type`): an `Input` with a trailing icon button (lucide `Eye` / `EyeOff`, `type="button"`, `aria-label` "Show password" / "Hide password", `aria-pressed`) that toggles `type` between `password` and `text`. Not in `components/ui` (shared shadcn folder).
- `server-app/src/lib/password-limit.ts`:
  - `PASSWORD_LIMIT_MAX = 5`, `PASSWORD_LIMIT_WINDOW_SECONDS = 900`, `passwordLimitKey(userId) = "password|" + userId`.
  - `consumePasswordAttempt(userId, now?)` returns `{ allowed: true } | { allowed: false; retryAfterSeconds }`.
  - `clearPasswordAttempts(writer, userId)` deletes the row with that key.
- `POST /api/profile/password` (file `server-app/src/app/api/profile/password/route.ts`). Checks run in this order:
  - 403 foreign Origin, 401 no session, 415 non-JSON;
  - 400 bad body (first zod message);
  - 429 + `Retry-After` header, `"Too many attempts. Try again later."`;
  - 400 `"Current password is incorrect"`;
  - 400 `"This account has no password to change"` when there is no credential row;
  - 500 `"Could not change the password"` when the transaction throws;
  - 200 `{ ok: true }`.
  - All errors use the `{ ok: false, error }` shape from `jsonError`.
- UI:
  - `server-admin/src/components/profile/profile-card.tsx` exports `ProfileCard({ user })`. `user` = `AppUser` fields: `name, username, email, firstName, lastName, phone, address, birthDate, gender, image`.
  - `server-admin/src/components/profile/profile-form.tsx` exports `ProfileForm({ ...fields, onCancel, onSaved })`.
  - `server-admin/src/components/profile/change-password-form.tsx` exports `ChangePasswordForm()`.

## Tasks
- [x] T1 Audit vocabulary and validators · files: `server-app/src/shared/audit.ts`, `server-admin/src/lib/audit-format.ts` (+ `.test.ts`), `server-app/src/lib/audit.test.ts` (category list), `server-app/src/lib/validators.ts` (+ a validators test, existing or new; unverified which) · tests: label "Password changed"; category "account"; `describeChange` returns ""; `profileSchema` accepts a past `birthDate` and rejects a future or invalid one; `changePasswordSchema` checks rules, mismatch and "same as current"; `signUpFormSchema` rejects a mismatched `confirmPassword` and accepts a matching one, and `signUpSchema` still accepts a body without `confirmPassword` · done when: `pnpm typecheck` and the tests are green.
- [x] T2 `PATCH /api/profile` accepts `birthDate` · files: `server-app/src/app/api/profile/route.ts` (add `"birthDate"` to the multipart key list), `server-app/src/test/api/profile-update.test.ts` · tests: `birthDate` is saved and listed in `changedFields`; a future or invalid date returns 400 with no writes; `username`/`email` are still ignored; a gender change writes nothing to `tripMembers`/`tripRequests` · done when: the tests are green.
- [x] T3 Password limiter · files: `server-app/src/lib/password-limit.ts`, `password-limit.test.ts` (fake db like `chat-limit.test.ts`) · tests: upserts key `password|u-1`; allowed at count 5, refused at 6 with the seconds left (at least 1); `clearPasswordAttempts` deletes from `rateLimit` · done when: green.
- [x] T4 `POST /api/profile/password` · files: the new route, `server-app/src/lib/api-auth.ts` (add `sessionId: session.session.id` to `Guard` ok), `server-app/src/test/helpers.ts` (`$context.password.verify: async ({password, hash}) => hash === \`hashed:${password}\``), new `server-app/src/test/api/profile-password.test.ts`, plus a row each in `hardening.test.ts` and `authz.test.ts` · tests:
  - 403, 401, 415 and 400 cases;
  - wrong current password returns 400 and updates nothing;
  - with the limiter mocked to refuse: 429 with `Retry-After`, `verify` not called;
  - success: `account` is updated with `hashed:<new>`; the `session` table gets a delete; the limiter key is cleared; an `account.password_changed` event is recorded with holder actor, empty `changedFields`, and no password text in its payload;
  - a failed transaction returns 500 and records no event.
  - done when: green, and `pnpm test` is green.
- [x] T5 Shared profile card · files: move `components/joiner/profile-form.tsx` to `components/profile/profile-form.tsx` (add a birth date `Input type="date"` with `max` = today, Cancel button, `onSaved`), new `profile-card.tsx` (view with avatar, a `dl` of username, email, phone, address, birth date and gender, an "Edit" button, then the form; Cancel goes back to the view; Save calls `router.refresh()` and goes back to the view), `app/(organizer)/organizer/profile/page.tsx`, `app/(joiner)/joiner/profile/page.tsx`, delete `components/organizer/gender-form.tsx` · tests: none (no component tests); `pnpm typecheck`/`lint` · done when: both pages render the card, with no imports of the removed files.
- [x] T6a Password input with eye toggle + signup confirmation · files: new `server-admin/src/components/password-input.tsx`; `components/auth/signup-form.tsx` (resolver `signUpFormSchema`, add a "Confirm password" field after Password with autocomplete `new-password`, both via `PasswordInput`, and skip `confirmPassword` when building the FormData); `components/auth/login-form.tsx` (password via `PasswordInput`) · tests: covered by T1 schema tests; `pnpm typecheck`/`lint` · done when: signup shows the confirm field, a mismatch shows "Passwords do not match" and blocks submit, the eye toggles visibility on login and signup.
- [x] T6 Change password UI · files: `components/profile/change-password-form.tsx` (all three fields use `PasswordInput`; react-hook-form + `zodResolver(changePasswordSchema)`, autocomplete `current-password`/`new-password`, `clientFetch("/api/profile/password", { json })`, on success reset the form and toast "Password changed. Other sessions were signed out."), `app/(organizer)/organizer/settings/page.tsx` (add a card), new `app/(joiner)/joiner/settings/page.tsx` (metadata "Settings"), `components/joiner/joiner-nav.tsx` (add `{ href: "/joiner/settings", label: "Settings", icon: Settings }`) · done when: the form shows on both pages.
- [x] T7 Avatar links, e2e, docs · files:
  - `organizer-nav.tsx` l.129: wrap in `<Link href="/organizer/profile" aria-label="My Profile">`;
  - `joiner-nav.tsx` sidebar l.97: link to `/joiner/profile`;
  - `main-nav.tsx` l.56: link to `/joiner/profile`;
  - admin layout untouched;
  - `e2e/smoke.spec.ts`: add `/joiner/settings` to the redirect list; `POST /api/profile/password` with a foreign Origin returns 403; `POST /api/auth/change-password` returns 404;
  - `server-app/README.md`: endpoint table row;
  - CLAUDE.md: one line in the Auth section saying password change is our handler, not Better Auth's endpoint.
  - done when: `pnpm build && pnpm e2e` is green.

## Verification
- `pnpm check`, then `pnpm build && pnpm e2e`.
- SQL (learning): run against the local `tripshare` DB. Call `consumePasswordAttempt` 6 times, then `clearPasswordAttempts`. Run the route's transaction (update account, delete sessions where `userId` = X and `id` ≠ Y) on a seeded local user, and confirm the kept session row survives.
- In-app (Playwright MCP), preferably with server-app pointed at local Postgres (`DATABASE_URL=… DIRECT_URL=… pnpm dev`; process env overrides `.env.local`; unverified that the local DB has `alex` seeded):
  - the avatar in each of organizer header, joiner sidebar/header/mobile and landing navigates to the right profile page;
  - Edit opens the form, Cancel restores the values, Save of phone and birth date shows the new values;
  - a future birth date shows an error;
  - the `/admin/account-history` row shows "Password changed" (admin login is needed, so it may only be checkable as unit-covered);
  - change password in context A while context B is signed in as the same user: B lands on /login after a refresh, A stays signed in;
  - 6 wrong attempts give 429.
  - signup: a mismatched confirmation shows "Passwords do not match" and sends nothing (check the network panel; don't create a real account); the eye button toggles visibility on login, signup and change password.
- If the check runs on live data: don't replace alex's photo; afterwards set alex's password back to the README one; delete the `rate_limit` key `password|<alex id>`; note in the PR that the audit rows stay.

## Open questions
- None blocking. Wrong-current-password status 400, a 429 response with no minutes in the message, and `/joiner/settings` showing only the password form (no theme card) are my choices. Change them at plan approval if you want something else.

## Run notes
- PLAN gate 1: human added "confirm password" on signup and an eye toggle on password fields → added signUpFormSchema (T1) and T6a PasswordInput.
- VERIFY T6a: signup "Passwords do not match" never showed while other fields were empty (zod object `.refine` runs only after every field parses) → fix round 1: field-level check on confirmPassword in the form.
- VERIFY: verifier hit its 30-turn limit before reporting (16 UI checks in one run) → resumed it with "finish remaining checks and report".
- REVIEW T4: route logged the full error object on a failed transaction; DrizzleQueryError's message carries query params (the new password hash) → fix round 2: log only error name + postgres code. Also: test didn't assert the current session survives → fake db records delete `where`, test checks it excludes the current session. Plan order note: "no credential" is checked before verify (harmless; the plan listed it after).
- VERIFY SQL: no local Postgres on this Mac (setup-local-db.sh is Windows-only) → ran limiter (6 attempts, clear) and the password transaction on the live DB with a throwaway id, transaction rolled back; 5 allowed, 6th refused 900 s, 0 rows left.
