# Plan: Adults only: 18+ birth date rule

Spec: [spec.md](spec.md) · Status: approved 2026-12-03

## Approach
Put the rule in `server-app/src/lib/validators.ts` as plain calendar-string comparisons (UTC `today()`, no `join-rules` import). Signup and admin-create get an adult-only birth date field. Profile PATCH and admin PATCH keep only the existing past-date field in their schema, and their handlers add the age check only when the new date differs from the stored one, comparing against the row they already read and lock (`before`). The Better Auth `user.create.before` hook and `createCredentialUser` call the same helper as second defences. The client forms use the same helpers for `min`/`max`, and for profile/admin-edit they use a "kept or adult" field schema, so a stored under-18 date can still be saved unchanged.

Shared identifiers (exported from validators.ts, and so from `server-app/shared`). Every task and test must use these names:
- `MIN_AGE = 18`, `MAX_AGE = 120`
- `UNDER_AGE = "You must be at least 18 years old"`, `BIRTH_DATE_TOO_OLD = "Birth date is not valid"`
- `birthDateBounds(now = today()): { min: string; max: string }`: `max` = now minus 18 years, `min` = now minus 120 years. Shift the year only. A 02-29 that lands in a non-leap year becomes 02-28.
- `birthDateAgeError(birthDate: string, now = today()): typeof UNDER_AGE | typeof BIRTH_DATE_TOO_OLD | null`: `d > max` gives UNDER_AGE, `d < min` gives BIRTH_DATE_TOO_OLD.
- internal `pastBirthDate` (today's `isoDate.refine(d < today())`). `adultBirthDate` = pastBirthDate plus two refines with UNDER_AGE and BIRTH_DATE_TOO_OLD.
- `keptOrAdultBirthDate(stored?: string)`: like adultBirthDate, but `d === stored` passes.
- `profileFormSchema(storedBirthDate: string)`: same fields and at-least-one refine as `profileSchema`, with `birthDate: keptOrAdultBirthDate(stored).optional()`. Build both from one shared shape object, because zod 4 refuses `.extend` on a refined object.
- New i18n keys: `validation.underAge`, `validation.birthDateTooOld`, `auth.signup.birthDateHint`.

## Options considered
- Age check in the profile/admin PATCH zod schema with the stored date passed in: the server would have to read the row before parsing (an extra query, outside the lock). Not chosen; the handler check reuses `before`.
- Move `ageOn` from join-rules into validators and re-export it: same result, but it touches join-rules for no gain. Not chosen. A test proves the bounds agree with `ageOn` on edge dates instead.
- Admin PATCH always requires 18+: then an admin could not edit any field of a legacy minor account without changing its birth date, which goes against "leave existing ages as they are". Not chosen; admin PATCH uses the same rule as profile, so admins still cannot set a new under-18 date.

## Risks and assumptions
- ADRs: 0010 (all 7 locales, server errors mapped in `validation.ts`) is respected. 0003 is untouched: no schema change. 0009 is untouched. No migration.
- Existing tests that assert the opposite of the new behaviour:
  - `server-app/src/test/api/auth-photo-hook.test.ts` lines 24 and 39 call `before({image, gender})` with no birthDate and expect it to resolve. Add an adult `birthDate`.
  - `server-admin/src/i18n/validation.test.ts:62` ("signup under age" with 2999-01-01) will now return both the past and the UNDER_AGE messages. It keeps passing once UNDER_AGE is mapped. Add real under-18 and over-120 cases.
- Coupling:
  - `profileSchema.birthDate` currently reuses `signUpSchema.shape.birthDate`. It must switch to `pastBirthDate`, or every profile save is age-checked.
  - `adminUserSchema.birthDate` switches to `pastBirthDate`. `adminCreateUserSchema` extends `birthDate: adultBirthDate`.
  - `user-form-dialog.tsx`'s `createSchema` must become `adminCreateUserSchema`, because today it extends `adminUserSchema` and would skip the age rule.
  - `server-app/README.md` endpoint rows for signup/profile/admin need "400 under 18".
- Assumptions: the hook's `newUser.birthDate` may be untyped. If it is not a string, reject with "Pick a valid date". Midnight-UTC SSR/hydration differences in `max` are accepted. Compute the bounds in `useState(() => birthDateBounds())`, as profile-form does now.
- Learnings:
  - (a) "no object-level refine for form errors": every age rule is a field-level refine on `birthDate`.
  - (b) `@/db/client` must be mocked in tests: user-service and handler tests already do.
  - (c) don't count `state.updates`/`inserts`: assert there is no `user` insert/update and no audit event.
  - (d) `data-track`: no new buttons; the hint is text only.
  - (e) keep keys in state and call `t()` at render: render `vm(serverError)` instead of storing translated text.
  - (f) never log birth dates or caught error messages: the new paths log nothing.
  - (g) `git diff --cached` hygiene before commit.

## Tasks
- [x] **T1 Rule and schemas in validators.ts.**
  - Files: `server-app/src/lib/validators.ts`, `server-app/src/lib/validators.test.ts`.
  - Tests:
    - 18th birthday today accepted, tomorrow refused (UNDER_AGE)
    - exactly 120 accepted, 120 years plus 1 day refused (BIRTH_DATE_TOO_OLD)
    - future date still gives "Birth date must be in the past"
    - leap day with a fixed `now`: `birthDateBounds("2028-02-29").max === "2010-02-28"`
    - `birthDateAgeError` agrees with `ageOn` from `./join-rules` on edge dates (only the test imports join-rules)
    - `profileSchema` accepts an under-18 past date
    - `profileFormSchema("2015-01-01")` accepts "2015-01-01" and refuses "2016-01-01"
    - `adminUserSchema` accepts under-18; `adminCreateUserSchema` and `signUpSchema` refuse it
  - Done when: `pnpm test:file server-app/src/lib/validators.test.ts` is green.
- [x] **T2 Signup handler and Better Auth hook.**
  - Files: `server-app/src/lib/auth.ts` (create.before: `birthDateAgeError`, APIError BAD_REQUEST with its message), `server-app/src/test/api/signup.test.ts`, `server-app/src/test/api/auth-photo-hook.test.ts`.
  - Tests:
    - POST /api/signup with an under-18 date gives 400 `{error: UNDER_AGE}`, with no upload and no `signUpEmail` call
    - over 120 gives 400 BIRTH_DATE_TOO_OLD
    - an 18th birthday today gives 200
    - the hook rejects under-18, over-120 and a missing birthDate; it resolves for an adult
  - Done when: both files are green.
- [x] **T3 createCredentialUser guard.**
  - File: `server-app/src/lib/user-service.ts`: throw `new Error(ageError)` before `auth.$context` and the hash.
  - Test: `server-app/src/lib/user-service.test.ts`: under-18 rejects with UNDER_AGE and there is no insert into `user`/`account`.
  - Done when: green, and the seed dates (all 1990–2001) still pass.
- [x] **T4 Profile and admin handlers, age checked only on change.**
  - Files: `server-app/src/app/api/profile/route.ts`, `server-app/src/app/api/admin/users/[id]/route.ts`.
  - In profile/route.ts: inside the tx, after `before`, if `values.birthDate !== undefined && values.birthDate !== before.birthDate`, return `{ ageError }` before the update. Outside, remove the uploaded photo (as on the 404 path) and return 400.
  - In admin/users/[id]/route.ts: same logic, return 400 before the update.
  - Tests:
    - `server-app/src/test/api/profile-update.test.ts`: a changed under-18 / over-120 date gives 400 with no `user` update and no event, and the uploaded photo is removed. Same date as a stored under-18 row (`state.result = [row({birthDate: <17y>})]`) with a phone change gives 200. birthDate omitted gives 200.
    - `server-app/src/test/api/account-events.test.ts`: admin PATCH with a new under-18 date gives 400. Admin PATCH with an unchanged stored under-18 date gives 200. Admin POST with under-18 gives 400 and `createUser` is not called.
  - Done when: green.
- [x] **T5 i18n mapping and messages.**
  - Files: `server-admin/src/i18n/validation.ts` (`[UNDER_AGE]: "validation.underAge"`, `[BIRTH_DATE_TOO_OLD]: "validation.birthDateTooOld"`), all 7 `server-admin/src/i18n/messages/*.json` (the 3 keys), `server-admin/src/i18n/validation.test.ts` (cases "signup under 18" with a 17-year date and "signup over 120").
  - Done when: `pnpm test:file server-admin/src/i18n/validation.test.ts` and the parity test are green.
- [x] **T6 Forms.**
  - `server-admin/src/components/auth/signup-form.tsx`: the birthDate Input gets `min`/`max` from `birthDateBounds()` and `hint={t("birthDateHint")}`; render `vm(serverError)`.
  - `server-admin/src/components/profile/profile-form.tsx`: resolver `zodResolver(useMemo(() => profileFormSchema(birthDate), [birthDate]))`; `min`/`max` replace `maxBirthDate`; `vm(serverError)`.
  - `server-admin/src/components/admin/user-form-dialog.tsx`: create uses `adminCreateUserSchema`; edit is `adminUserSchema.extend({ birthDate: keptOrAdultBirthDate(user.birthDate), password… })`; the birthDate Input gets `min`/`max` (admin stays English, raw messages).
  - Done when: `pnpm typecheck` and `pnpm lint` are clean.

## Verification
- `pnpm check`, then `pnpm build && pnpm e2e`.
- In `pnpm dev`, on /signup in en and ro:
  - the picker max is today minus 18 and the min is today minus 120
  - the hint is visible
  - typing a 17-year-old date shows the translated error and keeps Submit disabled
- Do not submit a real account.
- In the profile as alex:
  - an unchanged date saves another field
  - a changed under-18 date shows the error
- Restore alex's fields afterwards.

## Open questions
- [nice] Admin PATCH checks age only when the birth date changes, the same as profile; the spec only covers "editing one's birth date". I assumed this. Say so if admins must always be forced to set a date of 18 or older.
- [nice] The over-120 message text "Birth date is not valid" was picked from the spec's "or similar".

## Run notes
- PLAN: the human rejected the backfill of existing accounts (Q "cum rulăm scriptul" → "nu mai corecta varstele deja existente") → spec scoped to no backfill, age checked on profile/admin edit only when the date changes.
- IMPLEMENT T1: tester called ageOn(d, new Date(...)) but ageOn takes ISO strings (TypeError in 6 tests, TS2345) → tester fixed the call to ageOn(d, now).
- REVIEW: APPROVE with suggestions → fix round 1: admin PATCH ageError returned from the tx (was a closure let narrowed to null); handler-test ymd(18) built with Date.UTC(year-18,…) rolls Feb 29 to Mar 1 → helpers derive boundaries from birthDateBounds(); README endpoint rows updated.
