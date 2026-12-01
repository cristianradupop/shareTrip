# Forgot password (reset by email)

Source: request in chat, 2026-11-29 ("Vreau la orice logare sa am optiunea de Forgot Password, si sa o pot reseta pe baza de email.")

## Problem

A user who forgets their password has no way back into their account: the only password change is `POST /api/profile/password`, which needs a session and the current password. Better Auth's reset endpoints are refused by the auth allowlist, and the app sends no email at all.

## Behaviour

- Given `/login` (the only sign-in form, also used by admins), there is a "Forgot password?" link that opens `/forgot-password`.
- Given `/forgot-password`, when the user submits an email address, then the page always shows "If an account exists for this email, we sent a reset link", whether or not an account exists, and the response time and status do not reveal it.
- Given an existing account with that email, then one email is sent (English) through Gmail SMTP from the project owner's Gmail: greeting with the user's name, a "Reset password" button and the plain link, "The link expires in 1 hour", and "If you didn't ask for this, ignore this email".
- The link works once and expires after 1 hour; it opens `/reset-password?token=…`, which asks for a new password and its confirmation (eye toggle on both, "Passwords do not match" shown as soon as they differ).
- Given a valid token and a new password that meets the signup rules (min 10, uppercase, lowercase, digit), when submitted, then the password is changed, the token is consumed, every session of that user is signed out (all devices), an `account.password_reset` audit event (holder actor, no password data) is recorded in the same transaction, and the user lands on `/login` with "Password changed, please sign in".
- Given an expired, used or unknown token, then `/reset-password` shows "This link is invalid or has expired" with a link back to `/forgot-password`, and nothing changes.
- Given a new password that breaks the rules or doesn't match the confirmation, then the form shows the error and nothing changes (the API returns 400).
- Reset requests are limited to 3 per email address per hour and 10 per IP per hour (DB-stored); past either limit the page still shows the same neutral message and no email is sent.
- The reset endpoints refuse a foreign Origin (403) and non-JSON bodies (415), like every other mutating handler.
- The admin console's account history shows "Password reset".
- `/privacy` lists Google (Gmail) as the email processor for password reset emails.
- If the mail settings are missing (e.g. local dev without them), the request page still shows the neutral message and the server logs one line without the address or token.

## Out of scope

- Email verification at signup, magic links, changing the email address.
- A custom domain or a paid email provider.

## Constraints

- Hosting stays free (ADR 0002): Gmail SMTP via an app password; the human creates the app password on their personal Gmail and puts `SMTP_USER` / `SMTP_PASS` (names to be confirmed in the plan) in Vercel (server-app project) and `server-app/.env.local`; agents never read them.
- CLAUDE.md: every account change records an audit event in the same transaction; a new auth feature adds its path to `server-app/src/lib/auth-paths.ts` (or is our own handler) and logs its account change; mutating handlers use `checkSameOrigin`, `requireJson`.
- A limiter keyed by raw IP relies on `pruneAnalytics` for cleanup (CLAUDE.md): keep it covered.
- Never log a caught error object, the email address or the token (learnings).
- New cookie or processor → update `/privacy` (ADR 0006).
- Demo users have `@demo.test` addresses that can't receive mail; the live demo needs an account with a real inbox.

## Open questions

- None.
