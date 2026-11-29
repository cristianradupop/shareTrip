# Gender "Prefer not to say", phone format, trip date error, safe profile logs

Source: request in chat, 2026-11-29 (follow-up to specs/profile-edit-password)

## Problem

Signup forces a male/female gender. Phone numbers accept almost anything (`/^\+?[0-9 ()-]{7,20}$/`), so stored numbers have mixed formats. On the trip form, a return date before departure only disables Create with no reason shown, because the schema's object `.refine` runs only once every other field parses (docs/learnings.md). `PATCH /api/profile` logs whole error objects, and a Drizzle error message carries the query params (phone, address, birth date).

## Behaviour

- Given signup, profile edit or the admin create/edit user form, the gender select offers "Male", "Female" and "Prefer not to say"; the last is stored as `user.gender = "unspecified"`.
- `ACCOUNT_GENDERS` is `["male", "female", "unspecified"]`; the Better Auth `user.create.before` / `update.before` hooks, `/api/session` and the `AccountGender` type accept it; profile card and admin tables show "Prefer not to say".
- Given a user with gender `unspecified`, they can request to join and be approved for mixed trips only; on women-only or men-only trips Join is disabled with the usual "Women only" / "Men only" reason (same as a null gender today).
- `pnpm db:backfill-gender` never changes a user whose gender is `unspecified` (it still only touches `gender IS NULL`).
- Given any phone input (signup, profile edit, admin user form), the value must be `+` followed by 8 to 15 digits, nothing else (regex `^\+[1-9][0-9]{7,14}$`); otherwise the field shows "Enter the country prefix followed by the number, digits only, e.g. +40712345678" and the form does not submit; the API returns 400 with the same message.
- A new idempotent script `pnpm db:normalize-phones` (`server-app/scripts/normalize-phones.ts`) fixes stored phones: it strips spaces, dashes, dots and parentheses; turns a leading `00` into `+`; turns a leading single `0` into `+40`; keeps the result only if it matches the new rule; leaves every other value untouched and prints those user ids (no phone numbers) so they get fixed at the next edit. `--dry-run` prints what would change without writing. Each change is recorded in the audit log as `account.edited` with changedFields `["phone"]`, actor = system.
- Given the trip create or edit form, when both dates are set and the return date is before the departure date, the return date field shows "Return date can't be before the departure date" immediately (even while other fields are empty) and the submit button stays disabled; same-day return stays allowed. `tripSchema` keeps its refine as the server backstop, with the same message.
- `PATCH /api/profile` (`server-app/src/app/api/profile/route.ts`) logs only the error name and the postgres `cause.code` in its three `console.error` calls, never the error object or its message.

## Out of scope

- Forgot password / reset by email (separate change).
- Per-country phone validation (no libphonenumber).
- Changing trip gender options or the join rules for male/female users.

## Constraints

- No migration: `user.gender` and `user.phone` are text (ADR 0003 not triggered).
- Backfills are idempotent `server-app/scripts/*` + `db:*` package scripts, not migrations (learnings).
- Every account change records an audit event (CLAUDE.md), also from the script.
- Cross-field form checks use `useWatch` in the form, refine as backstop (learnings).
- Log only `error.name` + `cause.code` (learnings).
- `server-app/src/shared` stays DB-free; shared validators change in a small PR.
- The human chose: run `pnpm db:normalize-phones` on the live DB right after merge, without a separate OK.

## Open questions

- None.
