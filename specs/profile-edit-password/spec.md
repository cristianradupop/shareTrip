# Profile edit and password change

Source: request in chat, 2026-11-29

## Problem

The avatar top-right in the header is not a link on desktop, so users have no quick way to their profile. The profile cannot be fully edited: organizer only edits gender, joiner has an always-on form without birth date, and there is no Edit button. There is no way to change a password: Better Auth's `/change-password` is disabled on purpose (specs/admin-console) so that every account change goes through our audited handlers.

## Behaviour

- Given a signed-in user, when they click the header avatar in the organizer zone, then they land on `/organizer/profile`.
- Given a signed-in user, when they click any avatar in the joiner zone (mobile header, desktop header, sidebar), then they land on `/joiner/profile`.
- Given a signed-in user on the landing page, when they click the header avatar in `main-nav.tsx`, then they land on `/joiner/profile`.
- Given the admin layout, the avatar stays as it is.
- Given `/organizer/profile` or `/joiner/profile`, the page shows one shared profile card in read-only view with an "Edit" button; username and email are shown but never editable.
- Given the read-only view, when the user clicks "Edit", then the same card becomes a form with first name, last name, phone, address, birth date, gender and profile photo (replace only), and "Save" / "Cancel".
- Given the form, when the user clicks "Cancel", then the card returns to the view with the unchanged values.
- Given valid changes, when the user clicks "Save", then `PATCH /api/profile` stores them, records `account.edited` with the changed fields, the card returns to the view and shows the new values (router.refresh).
- Given a birth date that is not a valid past date, when saved, then the API returns 400 and nothing changes.
- Given a body with `username` or `email`, `PATCH /api/profile` ignores or rejects those fields; they never change.
- Given a gender change, existing memberships and requests are untouched; the gender rule only applies to new requests.
- The separate GenderForm on `/organizer/profile` is removed.
- Given `/organizer/settings` and a new `/joiner/settings` (linked in the joiner nav), both show a "Change password" button; when clicked, it reveals the same form (current password, new password, confirmation) with "Save password" and "Cancel"; Cancel or a successful change hides the fields again, empty.
- Given a correct current password and a new password that meets the signup rules (min 10, uppercase, lowercase, digit), differs from the current one and matches the confirmation, when submitted, then `POST /api/profile/password` changes the password, signs out every other session of the user, keeps the current one, and records `account.password_changed` (no password data) in the same transaction.
- Given a wrong current password, then the API returns an error, the password is unchanged, and the attempt counts toward a limit of 5 failed attempts per user per 15 minutes (stored in the DB, keyed by user id); past the limit it returns 429.
- Given a new password that breaks the rules, equals the current one, or does not match the confirmation, then the API returns 400 (the form also checks before sending).
- `POST /api/profile/password` refuses a foreign Origin (403), a non-JSON body (415) and no session (401).
- Given the signup form, there is a "Confirm password" field; when it differs from the password, then the form shows "Passwords do not match" and does not submit. `/api/signup` is unchanged.
- Given any password field on login, signup or change password, when the user clicks the eye button, then the typed password becomes visible; clicking again hides it.
- `/api/auth/change-password` still returns 404; the auth allowlist stays at 4 paths.
- The admin console's account history shows `account.password_changed`.

## Out of scope

- Admin zone profile/password pages.
- Deleting the profile photo.
- Password reset by email, editing username or email.
- Retroactive gender checks on memberships/requests.

## Constraints

- ADR 0005: server-app has handlers only, server-admin has the UI.
- CLAUDE.md: mutating handlers call `checkSameOrigin`, `requireApiUser` before reading the body, `requireJson`/`requireMultipart`; every account change records an audit event in the same transaction; `server-app/src/shared` stays DB-free; shared files changed in small PRs.
- Rate limit keyed by user id, not raw IP (independent of `pruneAnalytics`).
- No new cookie or tracked field, so `/privacy` does not change (ADR 0006).
- Migrations, if any, backward compatible (ADR 0003).
- Joiner zone belongs to the other developer: the user approved replacing its profile form with the shared component; tell the colleague.

## Open questions

- None.
