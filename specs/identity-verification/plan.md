# Plan: Identity verification (optional ID / passport upload)

Spec: [spec.md](spec.md) · Status: approved 2026-11-30

## Approach
Verification data goes in a new table of ours, `identity_verifications` (one row per user, FK to `user` with cascade). Better Auth's generated `user` schema and `/api/session` stay as they are. OCR runs in server-app with tesseract.js and a bundled `eng.traineddata`, restricted to the MRZ band at the bottom of the image. Pure, unit-tested modules handle MRZ parsing (TD3 / TD2 Romanian CI / TD1 CEI with check digits), name matching and the HMAC document hash; the OCR module is mocked in every test. Sign-up takes an optional `document` field. A new `/api/profile/verification` (GET/POST/DELETE plus `/image`) handles Edit profile. Every read that shows a badge gets a computed `verified` boolean (expiry >= today in UTC).

## Options considered
- Store verification as columns on Better Auth `user` (additionalFields): needs a CLI regen (ADR 0003) and puts the doc hash in the session payload. Rejected.
- Separate `identity_verifications` table, read through a correlated `exists` (`verifiedExpr(userIdCol)`): one subquery per row, Better Auth untouched, unique index on the hash. Chosen.
- Traineddata from the tesseract CDN at cold start: slower, and it needs the network on every cold start. Committing tessdata_fast `eng` (about 4 MB, Apache-2.0) to `server-app/ocr/` is deterministic. Chosen.
- Rendering the demo images: Playwright Chromium (already a root dev dependency) screenshots HTML, so no new image library. Chosen over adding `@resvg/resvg-js` or `sharp` (neither is installed).

## Risks and assumptions
- ADRs: 0002 is kept (OCR stays inside the function, `export const maxDuration = 60` on the OCR routes, 40 s OCR timeout reported as "unreadable"). 0005 is kept (OCR, storage and DB in server-app; UI in server-admin). 0003 is not touched (no Better Auth schema change). 0006: no new cookie, `/privacy` gets an ID section. 0007: no new list. Proposed: a short ADR 0009 "identity verification: own table, server-side OCR, private bucket".
- Unverified:
  - the tesseract.js version and its API (`createWorker(lang, oem, { langPath, cachePath: "/tmp", gzip: false })`, `setParameters({ tessedit_char_whitelist })`, `recognize(buf, { rectangle })`). The coder checks the installed types.
  - Next tracing of tesseract's node worker script and the core wasm. T3 adds `serverExternalPackages: ["tesseract.js","tesseract.js-core"]` plus `outputFileTracingIncludes` for `/api/signup` and `/api/profile/verification` (`./ocr/**`, the tesseract worker and core files). It can only be proven on a Vercel preview.
  - `createSignedUrl(path, 60)` in supabase-js 2.119 is unverified. `signUpEmail` returning `{ token, user }` is verified in the `.d.mts`.
- Body limit: photo 2 MB + document 2 MB is under 4.5 MB. The browser downscales the document (long side <= 2000 px, JPEG q 0.9) so the MRZ stays legible.
- Signed URL: shown with a plain `<img referrerPolicy="no-referrer">`, never `next/image`, because the optimizer would cache the private image on Vercel. No `remotePatterns` change.
- Sign-up race: the hash is checked first. If the unique insert still fails after `signUpEmail`, the account stays unverified, the image is deleted and the response is `{ ok: true, idError: "already_used" }`.
- Admin delete: the admin user DELETE must also delete the private image (best effort, after commit).
- My decisions, open to reversal:
  - The admin PATCH name change also applies the "clear if no longer matching" rule (actor: admin).
  - Wrong document type or a non-ROU ID card gets its own code, `unsupported`.
  - MRZ without an expiry date (permanent CI) counts as `unreadable`.
  - Seed split: alternate accounts (even index ordered by `createdAt, id`), document type alternates passport / CEI, fixed expiry 2031-12-31.
- Demo images (human update): a small but clearly visible "SPECIMEN" label in the top corner of the card, never covering or overlapping the MRZ band. Generic layout, invented numbers.
- Learnings:
  - mock `@/db/client` in every new test;
  - `checkSameOrigin` + `requireMultipart` on POST verification and signup;
  - seed as an idempotent `db:*` script, not a migration;
  - run the new SQL on the local `tripshare` Postgres (UTC) before gate 2;
  - no `Date` in raw `sql`: `verifiedExpr` uses the `todayIso()` string;
  - wrap the correlated `exists` in an outer sql``;
  - log only `errorSummary(error)`, never OCR text or caught errors (they can carry the MRZ or CNP);
  - no exact counts on `state.updates`/`state.inserts` in handler tests;
  - the human must `git add server-app/.env.example`;
  - e2e asserts only paths that fail before the DB.
- Shared identifiers (all tasks use exactly these):
  - Table `identity_verifications` / `identityVerifications` (`server-app/src/db/schema/identity.ts`). Columns: `user_id` pk, `doc_type`, `mrz_format`, `issuing_country`, `expires_on` (date, string mode), `mrz_surname`, `mrz_given_names`, `doc_hash` (unique), `image_path`, `verified_at`.
  - `server-app/src/shared/identity.ts`:
    - `IdDocType = "passport"|"id_card"`
    - `IdCheckCode = "unreadable"|"unsupported"|"expired"|"name_mismatch"|"already_used"`
    - `ID_CHECK_MESSAGES: Record<IdCheckCode,string>` (already_used = "This document is already used by another account")
    - `IdVerificationView = { verified: boolean; docType: IdDocType; issuingCountry: string; expiresOn: string; verifiedAt: string }`
  - Responses:
    - `GET /api/profile/verification` -> `{ verification: IdVerificationView|null }`
    - `GET /api/profile/verification/image` -> `{ url: string }` (60 s, no-store)
    - `POST` (multipart field `document`) -> `{ ok:true, verification }` or 422 `{ ok:false, error, idError }`
    - `DELETE` -> `{ ok:true }`
    - signup: same 422 shape, form field `document`
    - `PATCH /api/profile` adds `verificationCleared?: true`
  - Audit: `account.id_verified`, `account.id_replaced`, `account.id_removed`, `account.id_cleared`. Labels: "ID verified", "ID replaced", "ID removed", "ID verification cleared". `changedFields` stays empty; no document data in any event.
  - Type fields: `FeedTrip.organizerVerified`, `TripPerson.verified`, `ChatPerson.verified` (all boolean), `AdminUserRow.verification: { status: "verified"|"expired"; docType: IdDocType; expiresOn: string } | null`.
  - Env: `SUPABASE_ID_BUCKET` (default `id-documents`), `IDENTITY_HASH_SECRET`.
  - Hash: `hashDocumentNumber(docType, country, number)` = HMAC-SHA256 hex.
  - UI: `VerifiedBadge` at `server-admin/src/components/verified-badge.tsx`.

## Tasks
- [x] T1 Pure checks · files: `server-app/src/shared/identity.ts`, `server-app/src/lib/mrz.ts` (`checkDigit`, per-field OCR fixes O/0 I/1 B/8 S/5 Z/2, `parseMrz(text)` -> TD3/TD2/TD1 fields or null), `server-app/src/lib/mrz-build.ts` (builds valid MRZ lines for specimens and the seed), `server-app/src/lib/name-match.ts` (`nameMatches({firstName,lastName}, mrzWords)`: NFD, strip diacritics, uppercase, any order, every last-name word and at least one first-name word within Levenshtein 1; exact match for words of 2 chars or fewer) · tests: `mrz.test.ts` (valid TD3/TD2/TD1, bad check digit, OCR noise fixed), `mrz-build.test.ts` (round trip through `parseMrz`), `name-match.test.ts` ("Pop Cristian" vs `POP<<CRISTIAN<RADU` passes, "Ion Ionescu" fails, one typo passes, diacritics, swapped order) · done when: `pnpm test:file server-app/src/lib/mrz.test.ts` and the others are green.
  - Seams the tests fix (all tasks): tests import `@/shared/identity`. `@/lib/ocr` exports `recognizeMrz(bytes: Uint8Array): Promise<string>`; a rejection maps to `unreadable`. `parseMrz` -> `{format, docType, issuingCountry, documentNumber, surname, givenNames (space-joined), expiresOn: "YYYY-MM-DD"|null}` or null. `buildMrz({format, issuingCountry, documentNumber, surname, givenNames, birthDate, sex, expiresOn})` -> lines joined by "\n". `nameMatches({firstName,lastName}, string[])` -> boolean. `checkIdDocument` ok `doc` has `docType, issuingCountry, expiresOn, documentNumber, surname, givenNames, mrzFormat`. `hashDocumentNumber` reads `IDENTITY_HASH_SECRET` (throws if missing). Storage: `uploadIdDocument(bytes, ext)` -> `{ok, path}` with path `<uuid>.<ext>`, `deleteIdDocument(path)` best effort, `signIdDocumentUrl(path)` -> string|null. Data: `findByHash(hash)` -> `{userId}|null`; `upsertVerification(tx, ...)`, `deleteVerification(tx, ...)`. Handlers read the user's own verification row with plain `db.select` (fields `docType, issuingCountry, expiresOn, verifiedAt, imagePath, mrzSurname, mrzGivenNames, docHash`). `api/profile/verification/image/route` exports GET. Untested: POST rate limit, admin PATCH/DELETE identity behaviour, chat `loadPeople` flag.
- [x] T2 Table, private bucket, hash · files: `server-app/src/db/schema/identity.ts` + `index.ts`, the generated `server-app/drizzle/0007_*.sql` (`pnpm db:generate`, never hand-edited), `server-app/src/lib/storage.ts` (export `detectImageType`; `uploadIdDocument` -> path, `deleteIdDocument(path)` refuses any path outside the generated pattern or `seed/`, `signIdDocumentUrl`), `server-app/src/lib/id-hash.ts`, `server-app/scripts/setup-storage.ts` (also creates the private bucket, `public: false`), `server-app/.env.example` · tests: `id-hash.test.ts` (stable output, different secret gives a different hash), storage path guard test · done when: the migration adds a table only and `pnpm db:check` passes.
- [x] T3 OCR + orchestration · files: `server-app/src/lib/ocr.ts` (server-only, reads the image size from the PNG IHDR / JPEG SOF, recognizes the bottom 40%, timeout, worker terminated in `finally`), `server-app/src/lib/identity-check.ts` (`checkIdDocument(file, names, todayIso)` -> `{ok:true, doc, bytes, ext}` or `{ok:false, code}`), `server-app/src/data/identity.ts` (`verifiedExpr`, `findByHash`, `upsertVerification(tx,...)`, `deleteVerification(tx,...)`), `server-app/next.config.ts`, `server-app/ocr/eng.traineddata`, `server-app/package.json` (tesseract.js) · tests: `identity-check.test.ts` with `@/lib/ocr` mocked (expired, unreadable, name mismatch, non-ROU ID card is unsupported, valid) · done when: tests green and `pnpm build` traces `ocr/**`.
- [x] T4 Handlers + audit · files: `api/signup/route.ts` (order: fields -> document check -> hash pre-check -> photo -> private upload -> `signUpEmail` -> tx insert + `account.id_verified`; every failure deletes the uploads), new `api/profile/verification/route.ts` and `api/profile/verification/image/route.ts` (`requireApiUser`; POST rate-limited to 10 per user per hour; replace: old image deleted after commit), `api/profile/route.ts` and `api/admin/users/[id]/route.ts` (clear on name mismatch -> `account.id_cleared`; admin DELETE removes the image), `server-app/src/shared/audit.ts`, `server-admin/src/lib/audit-format.ts` · tests: `src/test/api/signup-identity.test.ts`, `src/test/api/profile-verification.test.ts` (403 foreign origin, 415, 401, replace keeps the old one on failure, remove, the signed URL only for its owner), additions to `profile-update.test.ts`, `audit.test.ts`, `audit-format.test.ts` · done when: `pnpm test` is green.
- [x] T5 Badge flags on reads · files: `server-app/src/data/trips.ts` (feed and public trip columns), `data/requests.ts` (`listTripPeople`), `data/chat.ts` (`loadPeople`), `data/admin.ts` or `data/users.ts` (admin list), `server-app/src/shared/types.ts`, `server-app/src/shared/chat.ts` · tests: update `feed.test.ts`, `trip-detail.test.ts`, `users-list.test.ts`, `chat.test.ts` for the new fields · done when: tests green and the SQL runs on the local `tripshare` DB.
- [x] T6 UI · files:
  - new: `server-admin/src/components/verified-badge.tsx`, `server-admin/src/lib/image-downscale.ts` (pure `fitWithin` + canvas wrapper), `components/profile/id-verification-card.tsx` (status, "View document", upload/replace, "Remove document")
  - edited: `components/auth/signup-form.tsx` (optional field + consent line + `idError` message), `profile-form.tsx` (shows the `verificationCleared` warning), `(joiner|organizer)/profile/page.tsx`, `feed-trip-card.tsx`, `(main)/trips/[id]/page.tsx`, `trip-requests-dialog.tsx`, the chat inbox component, the admin users page, `(main)/privacy/page.tsx`
  - tests: `image-downscale.test.ts` (`fitWithin`)
  - done when: `pnpm check` is green and the badge appears only for verified users.
- [x] T7 Specimens, seed, docs · files: `server-app/scripts/identity/specimen-html.ts` (generic card / passport page, small corner "SPECIMEN" label, monospace MRZ), `scripts/generate-id-specimens.ts` -> committed `server-app/demo-ids/{valid,expired,name-mismatch}.png` (invented holder, e.g. "Maria Popescu"), `scripts/ocr-specimens.ts` (real OCR, prints the verdicts), `scripts/seed-verification.ts` (idempotent: skips existing rows, upserts `seed/<userId>.png`, system-actor audit, `--dry-run`), `server-app/src/lib/identity-seed.ts` (`pickSeedHalf`), `db:seed-verification` in both package.json files, README release steps, ADR 0009 · tests: `identity-seed.test.ts` (deterministic split, admins excluded) · done when: `ocr-specimens` prints valid / expired / name_mismatch.

## Verification
- `pnpm check`, then `pnpm db:generate` and `pnpm db:check`.
- `bash server-app/scripts/setup-local-db.sh`, then apply 0007 to the local `tripshare` DB and run `verifiedExpr`, the feed and the upsert there, per the tsx eval learning.
- From `server-app/`: `pnpm exec tsx --env-file=.env.local scripts/ocr-specimens.ts`.
- `pnpm build && pnpm e2e`.
- `pnpm dev` with the Playwright MCP:
  - sign up as Maria Popescu with valid.png: badge shows;
  - expired.png and name-mismatch.png: the matching errors, no account created;
  - profile: replace, remove, rename with the warning.
  - Restore the edited data afterwards.
- Vercel preview (after the user asks for a push): a cold-start sign-up with a document finishes in under 60 s.
- Release steps (only with the human's OK): `db:migrate`, `db:setup-storage`, set `IDENTITY_HASH_SECRET` on Vercel, `db:seed-verification`.

## Open questions
- [nice] Keep the decisions under Risks (admin rename clears verification, the `unsupported` code, permanent CI counts as unreadable, alternate-index seed split)? Each is easy to reverse.

## Run notes
- IMPLEMENT T3: test `identity-check` "OCR rejects (timeout)" failed because a one-line arrow `beforeEach(() => mock.mockReset().mockResolvedValue(...))` returned the mock and vitest ran it as teardown → tester wrapped the body in braces.
- IMPLEMENT T4: 3 test bugs (default param made `upload(undefined)` send a doc; IDENTITY_HASH_SECRET not stubbed in profile-verification.test.ts; duplicate sign-up mocked with plain Error, so coder widened route to `instanceof Error`) → tester fixed tests (real `APIError`), coder reverted to `instanceof APIError`.
- VERIFY T7: real OCR on a TD3 passport specimen returned `unreadable` (OCR dropped 9 `<` of the line-1 filler run; parseMrz requires exact 44 chars) and seed doc numbers `SD`+hex were misread (`1`→`I1`); coder only OCR-checked the TD1 card → fix round 1.
- VERIFY: human changed the sign-up rule mid-verify: a failed document must not block sign-up (account created unverified, `{ok:true, idError}` + hint) instead of 422 → spec updated, tester + coder change round.
- REVIEW: CHANGES — blocker: no tests for admin `verification` verified/expired mapping and chat `verified`; warnings: signup 500 when hash secret/DB pre-check/ID upload fails (breaks "never blocks sign-up"), misleading CNP line on /privacy, dead tesseract glob, README release order + endpoint table, no badge on group-chat sender names → fix round 2.
