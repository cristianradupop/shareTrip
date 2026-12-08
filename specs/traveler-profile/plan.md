# Plan: Traveler profile: bio, travel styles and stats

Spec: [spec.md](spec.md) · Status: approved 2026-12-08

## Approach
Add a new per-user table `traveler_profiles` (ADR 0009 pattern) and extend `PATCH /api/profile` so it upserts that row and records a single `account.edited` event. `bio` and `travelStyles` never go into `tx.update(user)`. `getOrganizerPage` left-joins the table and adds two separate correlated counts plus `memberSince`, so `GET /api/organizers/[id]` returns everything the public page and both profile editors need. There is no new endpoint: the joiner profile page reads its current values from `/api/organizers/${user.id}?size=1`, which the organizer profile page already calls. `/organizers/[id]` becomes one layout for everyone, and the `NewOrganizerHero` branch is removed.

## Options considered
- Editor reads bio and styles from `GET /api/organizers/:id` (chosen). The data is public anyway and the call already exists on `/organizer/profile`. Risk: a failed read followed by a save could wipe the values. Mitigation: the form sends `bio`/`travelStyles` only when they are dirty.
- Add them to `SessionUser` / `GET /api/session`. Rejected: the session comes from Better Auth, so this would add a query to every page load.
- A new `GET /api/profile`. Rejected as an extra endpoint for data that is already public.

## Risks and assumptions
- **"Finished" differs from what the rest of the app uses.** The spec defines a finished trip as `coalesce(return_date, departure_date) < today`. `isTripFinished` (`server-app/src/lib/rating-rules.ts`) uses `departure_date < today`, and the joiner card shows "Completed" from that moment. The plan follows the spec, so a trip that is under way shows as Completed but does not count in the stats yet.
- **Empty `set` in drizzle.** A PATCH with only `bio`/`travelStyles` leaves the user update empty, and drizzle's `.set({})` throws. `tx.update(user)` must run only when there are user fields.
- **Arrays in `changedFields`.** `changedFields` compares with `!==`, so it never detects array changes correctly. Compare `travelStyles` after sorting and joining, and store them de-duplicated in `TRAVEL_STYLES` order.
- **Shared files** (small PR, flag them): `server-app/src/db/schema`, `server-app/src/lib/validators.ts` (re-exported by `shared`), `server-app/src/shared/types.ts`. `server-admin/src/app/(organizer)/organizer/profile/page.tsx` is the colleague's zone: flag it in the PR.
- **ADRs.** 0005: DB and API in server-app, UI in server-admin. 0009: own table with FK on delete cascade. 0010: every string in 7 locales. No conflicts.
- **Learnings:**
  - Correlated subqueries are wrapped in an outer `sql` and get a SQL-capture test.
  - Stats are separate counts, not an OR across tables.
  - Today is passed as a `todayIso()` string, never a `Date` in raw `sql`.
  - The new SQL runs once against local `tripshare` (UTC) before gate 2.
  - Tests mock `@/db/client` and assert payloads and tables, not `state.sets`/`state.updates` counts.
  - `beforeEach` gets a braced body.
  - `data-track` on every new control.
  - Error keys stay in state and are translated with `vm()`/`t()` at render.
  - The migration comes only from `pnpm db:generate`.
  - e2e asserts only paths that fail before the DB.
  - Before review, check `git diff --cached`: don't stage `trips.ts.fixed`, `session-workspace/`, `specs/joiner-dashboard-enhancements/` or `server-app/.env.example`.
- Unverified: drizzle's `text().array().notNull().default(sql\`'{}'::text[]\`)` output. Check the generated `0011` SQL.

## Shared identifiers (every task and test uses these names)
- `validators.ts`:
  - `TRAVEL_STYLES = ["adventurer","explorer","relaxation","spontaneous","planner","cultural","foodie","nature","nightlife","budget"] as const`, `type TravelStyle`
  - `BIO_MAX = 500`, `BIO_TOO_LONG = "About me must be at most 500 characters"`, `TRAVEL_STYLE_INVALID = "Pick travel styles from the list"`
  - `profileShape` gains `bio: z.string().trim().max(BIO_MAX, BIO_TOO_LONG).optional()` and `travelStyles: z.array(z.enum(TRAVEL_STYLES, TRAVEL_STYLE_INVALID)).max(10).optional()`. No transforms. The handler turns "" into null and de-duplicates.
- Schema: `travelerProfiles` in `server-app/src/db/schema/traveler-profiles.ts`, table `traveler_profiles`: `user_id` text PK FK `user.id` on delete cascade; `bio` text null; `travel_styles` text[] not null default `'{}'`; `updated_at` timestamp defaultNow not null.
- `types.ts`: `export type TravelerStats = { tripsOrganized: number; tripsJoined: number; memberSince: string }` (ISO timestamp); `OrganizerPageResponse.organizer` gains `bio: string | null; travelStyles: TravelStyle[]; stats: TravelerStats`.
- Audit `changedFields` names: `bio`, `travelStyles`.
- Multipart contract: field `bio`, plus `travelStyles` repeated once per style. The client sends a single `travelStyles=""` to clear the list. The server reads styles only if `form.has("travelStyles")`, using `getAll().filter(v => v !== "")`.
- i18n: `enums.travelStyle.<key>`; `profile.form.{aboutTitle,aboutHint,bio,bioCount,styles}`; `profile.card.{bio,styles,nothingYet}`; `organizer.{aboutMe,travelStyles,noBio,noStyles,statsOrganized,statsJoined,memberSince}`; `validation.{bioTooLong,travelStyleInvalid}`.
- `data-track`: `profile-bio`, `profile-style-${key}`.

## Tasks
- [x] T1 Contract and table. Files: constants and `profileShape` fields in `server-app/src/lib/validators.ts`; types in `server-app/src/shared/types.ts`; `server-app/src/db/schema/traveler-profiles.ts` exported from `index.ts`; `pnpm db:generate` → `drizzle/0011_*`. Tests (`validators.test.ts`): `{bio:"x"}` alone passes; `{travelStyles:[]}` alone passes; 501-char bio fails with `BIO_TOO_LONG`; `["pirate"]` fails with `TRAVEL_STYLE_INVALID`. Done when `pnpm typecheck` passes and 0011 only creates the table (FK cascade).
- [x] T2 `PATCH /api/profile` stores bio and styles. File: `server-app/src/app/api/profile/route.ts`. Multipart reads `bio` and repeated `travelStyles`; `photoOnly` checks the whole body's keys; split `{bio, travelStyles, ...userValues}`; `tx.update(user)` only when `updates` is non-empty; read the `travelerProfiles` row, then insert with `onConflictDoUpdate` on `userId`, setting only provided keys and `updatedAt`; merge field names, one `recordEvent`. Tests (`server-app/src/test/api/profile-update.test.ts`): bio-only JSON → 200, insert into `travelerProfiles`, no set containing `bio`, one event with `["bio"]`; multipart with two `travelStyles` stores both; `""` clears to `[]`; empty bio → null; 501 chars → 400, unknown style → 400, nothing written; bio + firstName → exactly one `account.edited` event without bio text; cross-origin still 403.
- [x] T3 Public data. File: `server-app/src/data/ratings.ts` (`getOrganizerPage`): leftJoin `travelerProfiles`; wrapped `tripsOrganized` count (organizer, not cancelled, `coalesce(return_date, departure_date) < $today`); wrapped `tripsJoined` count over `trip_members` join `trips` (member, `trips.organizer_id <> user.id`, same finished filter); `memberSince` from `user.createdAt`; `travelStyles ?? []`. Tests: `ratings.sql.test.ts` captures `"trips"."organizer_id" = "user"."id"`, `"trip_members"."user_id" = "user"."id"`, `coalesce("trips"."return_date", "trips"."departure_date") <`, `"traveler_profiles"."user_id" = "user"."id"`, and no `= "id"`; update the `PAGE` fixture in `server-app/src/test/api/organizers.test.ts` and assert no email in the response.
- [x] T4 Editor on both profile pages. Files: `server-admin/src/components/profile/profile-form.tsx` (Textarea with `maxLength={BIO_MAX}` and counter, toggle buttons with `aria-pressed`, sends bio/styles only when dirty, "public" note); `profile-card.tsx` (read view, `traveler` prop); `app/(joiner)/joiner/profile/page.tsx` and `app/(organizer)/organizer/profile/page.tsx` fetch `/api/organizers/${user.id}?size=1`; `server-admin/src/i18n/validation.ts` 2 new keys; 7 `messages/*.json`. Tests: `validation.test.ts` badInputs row; parity test.
- [x] T5 Public page, one layout. Files: `server-admin/src/app/(main)/organizers/[id]/page.tsx` (header as today; About me, styles, stats; reviews when `hasOrganized`, else the new-organizer line); delete `components/ratings/new-organizer-hero.tsx` if only used here; `formatMonthYear(iso, locale)` in `server-admin/src/lib/format.ts` (UTC); `server-app/README.md`. Tests: `format.test.ts` `formatMonthYear("2026-03-31T23:30:00.000Z","ro-RO")` → "martie 2026".

## Verification
- `pnpm test:file` per file, then `pnpm check`.
- Confirm the `server-app/.env.local` host is localhost; `pnpm db:migrate` on local `tripshare` only, after the human approves the 0011 SQL.
- Read-only run of `getOrganizerPage` for alex and for a never-organized user (local DB).
- `pnpm build && pnpm e2e` (`/organizers/bad!id` still 404).
- Browser (local production build, alex): save bio + 3 styles on `/joiner/profile`, reload keeps them; counter stops at 500; `/organizer/profile` shows the same; logged out `/organizers/<alex id>` shows About me, styles, stats, member since, reviews; a never-organized user shows the nothing-yet texts and the new-organizer line; ro and zh at 360px; restore alex's values afterwards.

## Open questions
- Resolved 2026-12-08 (human): "finished" = after the return date (or departure date when none), as in the spec.

## Run notes
- REVIEW: 3 warnings (no test for the organizer-seat/cancelled SQL rules, no test that a bio-only upsert leaves styles alone, /privacy not listing the new public fields) → fixed directly: 2 SQL assertions, fake db records onConflictDoUpdate set + 2 tests, privacy accountBody in 7 locales; also removed dead hero-slide CSS and replaced RHF watch() with useWatch (React Compiler lint warning).
