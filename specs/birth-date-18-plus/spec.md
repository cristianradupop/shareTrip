# Adults only: 18+ birth date rule

Source: user request 2026-12-03 ("nu lasa pe nimeni sub 18 ani sa isi faca cont")

## Problem

The sign-up form already asks for a birth date (required, `user.birth_date` NOT NULL since migration 0000), but it only checks that the date is in the past. Anyone, including children, can create an account. TripTogether must be adults only: nobody under 18 may create an account or set a birth date that makes them under 18.

## Behaviour

- Given a sign-up with a birth date that makes the person 18 or older today, when `POST /api/signup` runs, then the account is created as today.
- Given a sign-up with a birth date that makes the person younger than 18 today (turning 18 tomorrow included), when `POST /api/signup` runs, then it is refused with 400 and the error "You must be at least 18 years old", and no user row is written.
- Given a person whose 18th birthday is today, when they sign up, then it is accepted.
- Given a birth date more than 120 years ago, when signing up, then it is refused with 400 ("Birth date is not valid" or similar).
- Given a birth date in the future, when signing up, then it is still refused (the existing past-date rule keeps working).
- Given the Better Auth `user.create.before` hook, when an under-18 birth date reaches it by any path, then the user is not created (second defence, like photo and gender).
- Given `PATCH /api/profile` that changes the birth date to one under 18 or over 120 years, then 400 with the same messages.
- Given `PATCH /api/profile` whose birth date equals the stored one (or is omitted), then the save is not refused because of age, even if the stored date is under 18.
- Given an admin creating a user (`POST /api/admin/users`) or editing one's birth date (`PATCH /api/admin/users/[id]`) with an under-18 date, then 400 with the same message; admins cannot override.
- Given `createCredentialUser` called with an under-18 birth date (seed scripts, admin), then it throws and writes nothing.
- Given the sign-up form, then the date picker's `max` is today minus 18 years, the `min` is today minus 120 years, a hint under the field says "You must be at least 18 years old", and an under-18 submit shows that message in the reader's language (all 7 locales).
- The profile form and the admin user form use the same picker limits and the same translated error where they show birth date errors.

## Out of scope

- Changing or backfilling birth dates of existing accounts (the user explicitly decided: leave existing ages as they are).
- Checking age against the ID document MRZ (ADR 0009 unchanged).
- Notifying users.
- Any DB migration (the column already exists).

## Constraints

- One rule in `server-app/src/lib/validators.ts`, shared by signup, profile and admin schemas; `validators.ts` must not import `join-rules.ts` (cycle).
- Age compares calendar dates (YYYY-MM-DD, UTC "today" as the existing past-date rule does), not milliseconds.
- ADR 0010: every new UI string in all 7 message files, server-app errors untranslated but mapped in `server-admin/src/i18n/validation.ts`; new controls keep `data-track` conventions.
- Learnings: never log birth dates in server-app; no object-level zod refine for form errors.

## Open questions

- none
