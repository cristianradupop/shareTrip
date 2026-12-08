# Plan: My Trips includes the trips I organize

Spec: [spec.md](spec.md) · Status: approved 2026-12-08

## Approach

Change the source of the three joiner trip queries in `server-app/src/data/trips.ts` from `trip_members` to `trips`, filtered by "I organize it, or I am a member":
`where(or(eq(trips.organizerId, me), exists(select 1 from trip_members where trip_id = trips.id and user_id = me)))`.
Add a `role` select field (`'organizer'` when `trips.organizer_id = me`, else `'member'`). Affects `getJoinerTripsPage` (All and Past, count and page), `getUpcomingJoinerTrips` and `getJoinerOverview` (trips/upcoming counts). `toJoinerTrip` sets `canRate: false` for `role: "organizer"`.

UI (`server-admin/src/components/joiner/joiner-trip-card.tsx`): an "Organizer" label on the cover for `role === "organizer"`; the "View" link (joiner detail) hidden for those rows. The Group chat link stays: `listConversations` already includes trips where the user is organizer.

Options considered: (a) a UNION of members and organized trips: two queries to keep in step for count and paging, rejected; (b) inserting the organizer into `trip_members`: changes the seat math everywhere and needs a backfill, rejected.

## Risks

- Correlated `exists` in a select from `trips` joined with `user`: qualified table names must survive (learning, seen 2). Covered by a SQL-capture test.
- Mocked `@/db/client` never runs SQL: run the three queries read-only against live Postgres before gate 2.
- `JoinerTrip` is in `server-app/src/shared` (shared file); the field is optional, so nothing else breaks.

## Tasks

- [x] T1 Data layer: `role` field, organizer-or-member filter in `getJoinerTripsPage`, `getUpcomingJoinerTrips`, `getJoinerOverview`; `toJoinerTrip` never offers rating for organized trips; `JoinerTrip.role?: "organizer" | "member"` in `server-app/src/shared/types.ts`. Tests: `server-app/src/data/joiner-trip-card.test.ts` (toJoinerTrip) and a new `server-app/src/data/joiner-trips.sql.test.ts` (SQL capture: `"trips"."organizer_id" = $n` OR `exists (... "trip_members"."trip_id" = "trips"."id" ...)`, role case, no `from "trip_members"` as the main source).
- [x] T2 Card: "Organizer" label and no "View" link for `role === "organizer"`; new key `joiner.card.organizerBadge` in all 7 locales. Test: `server-admin/src/lib/joiner.test.ts` style helper `isOrganizedTrip` if logic is needed, plus the existing parity test.

## Verification

- `pnpm test:file server-app/src/data/joiner-trip-card.test.ts`, `pnpm test:file server-app/src/data/joiner-trips.sql.test.ts`
- Read-only run of the three queries on live Postgres via `pnpm exec tsx --conditions=react-server --env-file=.env.local --eval ...` from `server-app/` for a user who organizes trips (alex).
- `pnpm check`, `pnpm build && pnpm e2e`.

## Run notes
- IMPLEMENT T1: two older tests in `server-app/src/data/trips.sql.test.ts` asserted the old `from "trip_members" join "trips"` shape and broke; the plan did not name them → rewrote them to the new `from "trips"` shape, same intent.
- REVIEW: `organizer_id = $1 OR exists(trip_members ...)` can't use both indexes and would scan `trips` at load-test scale; also `hasRequested` and the dashboard "trips" label assumed joined-only → replaced with `trips.id IN (... UNION ALL ...)`, request-only `hasRequested`, "Your trips" label.
- VERIFY: `load-explain.ts` on `tripshare_load` (72k trips) not run: its env file is off-limits to agents → open for the human.

