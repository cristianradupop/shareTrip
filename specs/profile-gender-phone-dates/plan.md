# Plan: Gender "Prefer not to say", phone format, trip date error, safe profile logs

Spec: [spec.md](spec.md) · Status: approved 2026-11-29

## Approach
Make `server-app/src/lib/validators.ts` (exported to server-admin via `server-app/shared`) the single source for the account gender list and labels, the phone rule and the date-order check. Every ad hoc "male or female, else null" mapping switches to one `isAccountGender` guard. A pure `server-app/src/lib/phone.ts` holds the normalizer and a fix plan. `scripts/normalize-phones.ts` applies that plan one transaction per user, with an audit event from a new `"system"` actor. The trip form computes the date error from `useWatch`, and the schema refine stays as the backstop. `PATCH /api/profile` logs through a small `errorSummary` helper.

## Options considered
- Script actor `role: "admin"`, name "System": no type change, but it would show under the admin-only "audit" view as an "administrator". Rejected.
- Add `"system"` to `ActorRole` (chosen): `actorBadge` already falls through to `{ label: role, name: null }` and the column is `text`, so there is no migration.
- Script as a single SQL `UPDATE ... regexp_replace`: fast, but you can't unit test it, and it can't write per-row audit events or list the unfixable ids. Rejected for the TS plan/apply approach.

## Risks and assumptions
- ADRs: no migration (`gender` and `phone` are text), so ADR 0003 is not triggered. ADR 0005 is respected: shared code stays zod-only and `shared/types.ts` imports `AccountGender` by relative path. ADR 0006/0007 are not affected.
- The tighter phone rule rejects stored legacy formats on the next profile or admin edit until the script has run. The release step covers this.
- Fixtures: only `validators.test.ts` `validSignUp.phone` (`"+40 721 000 111"`) and its "Return must be on or after departure" assertion change. The other fixtures already match (`+40721000111`, `+12025550101`). The seeds `+4070000000N` and `+40000000000` match.
- Bug found and in scope: `server-admin/src/components/trips/trip-requests-dialog.tsx:186` shows every non-female gender as "Male", so `unspecified` would show as "Male".
- Admin users table: it has no gender column today. Only the admin form shows gender, so "admin tables" means the form select plus the organizer people dialog.
- Unverified: whether `pnpm db:normalize-phones --dry-run` forwards the flag through the root `--filter` delegation. The dry run therefore uses the direct tsx command (see Verification).
- Known normalizer edge: `+40 (0) 721…` becomes `+400721…`, which passes the rule. The spec does not handle it, so I accept it.
- Learnings that apply:
  - Backfill as an idempotent `scripts/` file plus a `db:*` script, named as a release step: T5.
  - Cross-field form check through `useWatch`, refine as the backstop: T4.
  - Log only `error.name` and `cause.code`: T6.
  - Mock `@/db/client` in tests: T2/T6 route tests use `dbModule()`; `phone.test.ts` is pure.
  - No exact counts on `state.updates`: assert tables and payloads.
  - Run new SQL once against real Postgres before gate 2: the script's select and update run against local `tripshare` (`setup-local-db.sh`) in T5 verification, not live.
  - No JS `Date` in raw `sql`: the script uses drizzle operators only.

## Shared identifiers (exact names)
In `server-app/src/lib/validators.ts`:
- `ACCOUNT_GENDERS = ["male","female","unspecified"] as const`
- `export type AccountGender = (typeof ACCOUNT_GENDERS)[number]`
- `export const isAccountGender = (g: unknown): g is AccountGender`
- `ACCOUNT_GENDER_OPTIONS = [{value:"male",label:"Male"},{value:"female",label:"Female"},{value:"unspecified",label:"Prefer not to say"}] as const`
- `PHONE_PATTERN = /^\+[1-9][0-9]{7,14}$/`
- `PHONE_FORMAT_MESSAGE = "Enter the country prefix followed by the number, digits only, e.g. +40712345678"`
- `RETURN_BEFORE_DEPARTURE = "Return date can't be before the departure date"`
- `returnBeforeDeparture(departure?: string, ret?: string): boolean` (true only when both are non-empty and ret < departure)

In `server-app/src/lib/phone.ts`:
- `normalizePhone(raw: string): string | null`
- `planPhoneFixes(rows: {id: string; phone: string}[]): { changes: {id: string; from: string; to: string}[]; unfixable: string[] }` (already valid rows appear in neither list)

Other files:
- `server-app/src/shared/audit.ts`: `ActorRole = "holder" | "admin" | "user" | "system"`
- `server-app/src/lib/audit.ts`: `SYSTEM_ACTOR: Actor = { id: "system", name: "System", role: "system" }`
- `server-app/src/lib/safe-error.ts`: `errorSummary(error: unknown): { error: string; code?: string }`
- `server-admin/src/lib/format.ts`: `accountGenderLabel(g: string | null): string | null`
- `server-admin/src/lib/trip-form.ts`: `returnDateError(departure?: string, ret?: string): string | undefined`

## Tasks
- [x] T1 Shared validators: gender list, options and type guard, the phone rule (`.trim().regex(PHONE_PATTERN, PHONE_FORMAT_MESSAGE)` in `signUpSchema.phone`, reused by profile and admin), and the date helper used by the `tripSchema` refine with the new message. Re-export `AccountGender` from `join-rules.ts` instead of its own type. `shared/types.ts` `AdminUserRow.gender` and `SessionUser.gender` become `AccountGender | null`; `user-service.ts` gender becomes `AccountGender`. · files: server-app/src/lib/validators.ts, validators.test.ts, join-rules.ts, join-rules.test.ts, src/shared/types.ts, src/lib/user-service.ts · tests: ACCOUNT_GENDERS equals the 3 values; sign-up/profile/admin accept "unspecified" and still reject "mixed", "" and "Male"; phone accepts `+40712345678` and `+12025550101`, rejects `+40 721 000 111`, `0712345678`, `+0123456789`, `+1234567` (7 digits), 16 digits and `abc`, with PHONE_FORMAT_MESSAGE; returnDate error uses the new message; same-day return is OK; `returnBeforeDeparture` returns false when either date is empty; `genderAllows("female","unspecified")` and `("male","unspecified")` are false, `("mixed","unspecified")` is true · done when: `pnpm test` and `pnpm typecheck` pass.
- [x] T2 Server gender plumbing: `auth.ts` drops its local `isAccountGender` and imports the guard. `api/session/route.ts:19`, `data/users.ts:49`, `data/requests.ts:19` `asGender` and `lib/feed-params.ts:22` `feedViewer` map through `isAccountGender(x) ? x : null`. Fix the comment at auth.ts:30. · files: those 5 files and their tests · tests: create.before/update.before accept "unspecified" (auth-photo-hook.test.ts); `feedViewer({id, gender:"unspecified"})` keeps it; signup with gender=unspecified gives 200 (signup.test.ts); an "unspecified" applicant is refused on a female trip (join.test.ts) · done when: an `unspecified` session user gets `wrong_gender` on women-only and men-only trips and `join` on mixed trips.
- [x] T3 UI gender: signup-form, profile-form and admin user-form-dialog use `ACCOUNT_GENDER_OPTIONS` instead of their local GENDERS. profile-card and trip-requests-dialog use `accountGenderLabel`. The profile-card/profile-form prop types become `AccountGender | null`. Add a `+40712345678` placeholder to the three phone inputs. · files: server-admin/src/components/{auth/signup-form,profile/profile-form,profile/profile-card,admin/user-form-dialog,trips/trip-requests-dialog}.tsx, server-admin/src/lib/format.ts (+ format.test.ts) · tests: `accountGenderLabel("unspecified")` returns "Prefer not to say", `null` returns null, `"female"` returns "Female" · done when: all three selects show 3 options and the people dialog no longer shows "Male" for unspecified.
- [x] T4 Trip form date error: in trip-form-dialog, `useWatch({control, name:["departureDate","returnDate"]})`, then `dateError = returnDateError(dep, ret)`. The returnDate FormField gets `error={dateError ?? err("returnDate")}` and `invalid={Boolean(dateError) || invalid("returnDate")}`, regardless of touched or showAll. `canSubmit &&= !dateError`. · files: server-admin/src/components/trips/trip-form-dialog.tsx, server-admin/src/lib/trip-form.ts, trip-form.test.ts · tests: `returnDateError` covers before (gives message), same day, after, and either date empty (all undefined) · done when: the message appears on the create form while the other fields are empty, and Create stays disabled.
- [x] T5 Phone normalizer and script. In `phone.ts`: trim, strip `[\s\-.()]`, then a leading `00` becomes `+`, else a leading single `0` becomes `+40`, then test against `PHONE_PATTERN`. In `scripts/normalize-phones.ts`: the first output line is `Mode: dry run (no writes)` or `Mode: write`. It selects id, name, email and phone from `user` and calls `planPhoneFixes`. In write mode, each change runs in its own `db.transaction`: `update(user).set({phone: to}).where(and(eq(user.id,id), eq(user.phone,from))).returning({id})`; if a row comes back, it calls `recordEvent(tx, buildEvent("account.edited", SYSTEM_ACTOR, accountSubject(u), {changedFields:["phone"]}))`. It prints counts plus the changed and unfixable user ids, never phone numbers. Add `SYSTEM_ACTOR` and the `"system"` ActorRole. Add `db:normalize-phones` to both package.json files, and a line in the CLAUDE.md Scripts section ("run once after this release"). · files: server-app/src/lib/phone.ts, phone.test.ts, scripts/normalize-phones.ts, src/lib/audit.ts, audit.test.ts, src/shared/audit.ts, server-admin/src/lib/audit-format.test.ts, server-app/package.json, package.json, CLAUDE.md · tests: `"+40 721-000.111"` → `+40721000111`; `"(0721) 000 111"` → `+40721000111`; `"0040721000111"` → `+40721000111`; an already valid value stays unchanged; `"abc"`, `"40721000111"` and `"000123"` → null; `planPhoneFixes` is idempotent (run on its own output it gives no changes) and leaves valid rows out; `buildEvent` with SYSTEM_ACTOR gives `actorRole:"system"`; `actorBadge` for system gives `{label:"system", name:null}` · done when: unit tests pass and a dry run against local `tripshare` prints the mode line and ids only.
- [x] T6 Safe profile logs: add `errorSummary` (the same logic as password/route.ts:53-57) and use it in the 3 `console.error` calls in `api/profile/route.ts`. Switch password/route.ts to it too. · files: server-app/src/lib/safe-error.ts (+ test), src/app/api/profile/route.ts, src/app/api/profile/password/route.ts, profile-update.test.ts · tests: `errorSummary` of an Error with `cause.code "23505"` gives `{error:"Error", code:"23505"}`, and a non-Error gives `{error:"unknown"}`; in profile-update.test.ts, spy on console.error, make the transaction reject with `new Error("Failed query ... params: +40721000111")`, and assert that no call argument contains "params" or the phone · done when: no console.error in the profile routes receives an error object.

## Verification
- `pnpm check`, then `pnpm build && pnpm e2e`.
- Local SQL: from server-app/, `pnpm exec tsx --env-file=<local tripshare env> scripts/normalize-phones.ts --dry-run`, then without `--dry-run` on local data. Then the dry run again: it must show 0 changes, which proves idempotency.
  - Orchestrator note: this Mac has no local Postgres (see docs/learnings.md). Instead: dry run against the live DB (select only, no writes) before gate 2; the write run happens after merge, per the spec.
- In-app checks (verifier, `pnpm dev`, signed in as `alex`; create no accounts):
  - On /signup, the gender select lists "Prefer not to say". Typing `0712 345 678` in phone shows PHONE_FORMAT_MESSAGE. Do not submit.
  - On the profile edit form, enter phone `abc`: the error shows and Save is blocked. Cancel without saving.
  - On the create-trip dialog, pick departure D+10 and return D+5 with everything else empty: the return-date message shows and Create is disabled. Same-day dates clear the message. Close the dialog with discard.
  - If anything does get saved by mistake: record alex's original values first and restore them.
- Post-merge release step (no separate OK needed, per the spec):
  1. `cd server-app && pnpm exec tsx --env-file=.env.local scripts/normalize-phones.ts --dry-run`. Check that the first line is `Mode: dry run (no writes)`.
  2. Run `pnpm db:normalize-phones`.
  3. Report the counts and the unfixable ids.

## Open questions
- None blocking.
- Assumption for you to confirm at gate 1: `errorSummary` also replaces the inline logic in password/route.ts. That is a small related refactor and can be dropped to keep the diff minimal.

## Run notes
