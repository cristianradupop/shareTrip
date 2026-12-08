# Plan: Accommodation details on a trip

Spec: [spec.md](spec.md) · Status: approved 2026-12-08

## Approach
Add six nullable, additive columns to `trips` (migration 0012 from `pnpm db:generate`). Use plain `text`, `integer` and `text[] DEFAULT '{}' NOT NULL` columns, with zod enums as the only gate. Six optional keys join `tripSchema`/`TRIP_FIELDS`. One pure helper, `toAccommodationColumns(t)`, applies the "own" clearing and the canonical facility order, and POST and `updateOrganizerTrip` both use it. `getPublicTrip` alone adds an `accommodation` object to `FeedTrip`, so the feed payload and the lists stay the same. That object feeds a new section on `/trips/[id]` and the My Trips edit path (`feedTripToOrganizerTrip`), so editing from there does not wipe the accommodation.

## Options considered
- pg enums for type and room type (`enum[]` for facilities): the DB checks values, but every new value needs `ALTER TYPE ... ADD VALUE` and values can't be removed. Not chosen.
- text/text[] with zod (chosen): adding a value only touches code; follows the `traveler_profiles.travel_styles` precedent (0011). Risk: SQL written by hand could store an unknown value, so the UI shows unknown values as they are (`enumLabel` fallback).
- Clearing "own" inside a zod `.transform` on `tripSchema`: would change `TripInput` for the client resolver. Not chosen; the clearing goes in the server-side helper.

## Risks and assumptions
- Deploy and migrate run together. Old code against the new schema is safe (POST lists its insert columns; new columns are null or `'{}'`). New code against the old schema 500s on trip reads until 0012 lands, the same short window 0011 had. `ADD COLUMN` with a constant default does not rewrite the table.
- A browser tab still holding the old bundle sends no accommodation keys, so an edit from it clears the accommodation. Accepted: only until the tab reloads.
- `changedFields` compares arrays by reference: pass `accommodationFacilities` in `ignore` and push it only when `join(",")` differs (as `api/profile/route.ts`).
- `OrganizerTrip` gets six required fields; `tsc` catches every hand-written one (fixtures, `feedTripToOrganizerTrip`).
- Existing tests that change meaning: `trip-upload.test.ts` "lists the 10 tripSchema keys"; `trip-form.test.ts` "contains every trip field as a string" and "carries no field besides the trip fields and photo"; `sendForm` in `server-app/src/test/helpers.ts` must `append` array elements.
- ADR 0005 (validation in server-app, `shared` DB-free), ADR 0010 (7 locales). No ADR conflict.
- Zone: `trip-form-dialog.tsx`, trip handlers, `data/trips.ts`, schema and `shared` are the colleague's or shared: flag in the PR. `server-app/README.md` trip rows need the new keys.
- Learnings: mock `@/db/client`; assert payloads, not counts; run the new SQL on local `tripshare` before gate 2; `data-track` on every new control; message keys in state, never `setError(t())`; never stage `trips.ts.fixed`, `session-workspace/`, `server-app/.env.example`.

## Shared identifiers
- `server-app/src/lib/validators.ts`: `ACCOMMODATION_TYPES = ["hotel","apartment","guesthouse","hostel","camping","own"]`, `ROOM_TYPES = ["single","double","shared"]`, `ACCOMMODATION_FACILITIES = ["wifi","breakfast","parking","pool","kitchen","ac","private_bathroom","pets","washing_machine","accessible"]` (`as const`); types `AccommodationType`, `RoomType`, `AccommodationFacility`.
- Keys: `accommodationType`, `accommodationStars`, `accommodationRoomType`, `accommodationFacilities`, `accommodationLocation`, `accommodationLink` (DB columns snake_case; audit names = keys).
- `ACCOMMODATION_LINK_INVALID = "Link must be an http or https address"`, `ACCOMMODATION_LOCATION_MAX = 200`, `ACCOMMODATION_LINK_MAX = 500`, `isHttpUrl(s)` (`URL.canParse`, `http:`/`https:`).
- `toAccommodationColumns(t: TripInput)`: `""` → null, facilities filtered in canonical order, `own` keeps only the type.
- `shared/types.ts`: `TripAccommodation = { type; stars; roomType; facilities; location; link }`; `FeedTrip.accommodation?` (only `getPublicTrip`); `OrganizerTrip` gets the six fields.
- i18n: `enums.accommodationType.*`, `enums.roomType.*`, `enums.facility.*`; `organizer.tripForm.{accommodation, accommodationType, stars, roomType, facilities, location, link, linkHint, notSpecified}`; `trip.accommodation.{title, type, stars (ICU plural), roomType, facilities, location, link, own}`.
- `enumLabel` kinds `"accommodationType" | "roomType" | "facility"`; data-track `trip-form-accommodationType`, `trip-form-accommodationStars`, `trip-form-accommodationRoomType`, `trip-form-facility-<key>`, `trip-accommodation-link`.

## Tasks
- [x] T1 Schema and validation · `server-app/src/db/schema/trips.ts`, generated `server-app/drizzle/0012_*`, `server-app/src/lib/validators.ts` · tests (`validators.test.ts`): accepts no keys, all-`""`, valid https link, stars `"3"`; refuses unknown type/room/facility, stars 0/6/2.5, links `javascript:alert(1)`, `data:text/html,x`, `ftp://x`, `example.com`, 501 chars, location 201 chars; `toAccommodationColumns`: own clears five, facilities deduped and ordered, `""` → null. Done when 0012 is only nullable `ADD COLUMN`s (facilities `text[] DEFAULT '{}'::text[] NOT NULL`).
- [x] T2 Multipart and handlers · `server-app/src/lib/trip-upload.ts` (`getAll` for facilities, ignore `""`), `server-app/src/test/helpers.ts` (`sendForm` appends arrays), `server-app/src/app/api/trips/route.ts`, `server-app/src/data/trips.ts` (`updateOrganizerTrip`) · tests: `trip-upload.test.ts` 16 keys + repeated facilities; `trips-create.test.ts` insert payload, own → nulls/`[]`, `javascript:` → 400 no insert; `trips-update.test.ts` / `data/trips.test.ts` set columns, `trip.edited` lists facilities only on change, location/link names listed.
- [x] T3 Read path · `server-app/src/shared/types.ts`, `server-app/src/data/trips.ts` (`getPublicTrip` → `accommodation`), `server-app/README.md` · tests (`trips.public.test.ts`): values mapped; fixture without columns → nulls/`[]`; `getFeed` items have no `accommodation`.
- [x] T4 Form · `server-admin/src/lib/trip-form.ts` + test, `trip-form-dialog.tsx`, `create-trip-dialog.tsx` (EMPTY), `server-admin/src/i18n/enum-label.ts`, 7 locale files · tests: `toTripFormValues` null → `""`; `feedTripToOrganizerTrip` carries accommodation; `toTripFormData` repeats facility keys; parity. Form: selects with "Not specified" → `""`, aria-pressed facility toggles, location/link inputs, others hidden when `own` (`useWatch`).
- [x] T5 Trip page · `server-admin/src/lib/trip-detail.ts` (`accommodationView`: null when empty, `{own:true}`, else fields + `linkHost` only when `isHttpUrl`) + test, `server-admin/src/components/trips/trip-accommodation.tsx` (`<a target="_blank" rel="nofollow noopener noreferrer ugc">` with hostname), `app/(main)/trips/[id]/page.tsx` · tests: empty, own, full, non-http link.

## Verification
- `pnpm db:generate`; human OK on 0012 SQL; confirm local host; `pnpm db:migrate` on local `tripshare`.
- Read-only SQL: existing rows null and `{}`; `getPublicTrip` on local Postgres.
- `pnpm check`, then `pnpm build && pnpm e2e`.
- Browser (local production build, alex): create a trip with hotel, 4 stars, double, wifi + pool, location, https link; `/trips/[id]` shows the section, link new tab with exact `rel` and hostname; edit to `own` → fields hidden, page shows only the own line, DB null/`{}`; audit lists names; edit from My Trips keeps it; trip without accommodation shows no section; ro labels; restore/delete test trips.

## Open questions
- Resolved 2026-12-08 (human): keep the form description, title the section "Accommodation (optional)"; no seed-demo change.

## Run notes
- REVIEW: 3 warnings (spec/en wording mismatch for own, star options read as 'black star' by screen readers, URL.canParse missing on older browsers) → fixed directly: spec wording aligned, star items labelled '★★★★ · 4 stars', isHttpUrl uses new URL in try/catch; also legend duplicate aria-hidden, accommodationView null when only a non-http link, page spacing.
