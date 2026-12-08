# Plan: Participants on the trip page

Spec: [spec.md](spec.md) · Status: approved 2026-12-08

## Approach
For a logged-in viewer, GET /api/trips/[id] makes one more read-only query after `getPublicTrip`: `getTripParticipants(tripId, organizerId)`. It reads `trip_members` inner-joined to `user` and left-joined to `traveler_profiles`, plus `verifiedExpr`. It is ordered by `joined_at` and then `user_id`, and capped at 50 rows. The response gains an optional `participants` field: an array (possibly empty) when there is a session, and no key at all for an anonymous visitor. A new server component, `TripParticipants`, renders the list under the "Organized by" block on /trips/[id], only when `participants` is defined.

## Options considered
- Sequential call after `getPublicTrip`, only when there is a session (chosen). Risk: one extra database round trip for logged-in viewers. In return there is no query for a 404 trip or an anonymous visitor, and the organizer id comes from the row we already have.
- Run it in parallel with `getPublicTrip`, joined to `trips` to exclude the organizer. Risk: it uses 2 of the 3 pool connections and runs a query for trips that are not visible. Rejected.
- Reuse `listTripPeople` (data/requests.ts). Risk: it selects birth date and gender and is paged for the organizer. The spec puts it out of scope. Rejected.

## Risks and assumptions
- ADR 0005: the session check stays in the handler (`getApiSession`, optional). The page only renders `participants` when the field is present.
- ADR 0007: not a counted list. At most 49 members fit (`maxTravelers` max 50), so `.limit(50)` falls under the "top-N, max 50" exemption. No paging.
- ADR 0009: `verifiedExpr(user.id)` checks expiry on read. ADR 0010: two new keys in all 7 locale files; style labels reuse `enums.travelStyle`.
- The response already contains `trip.organizerId` (for the rating-badge link); the spec line was corrected to "no new top-level `organizerId`, nothing private inside `participants`".
- Assumptions: the organizer is normally not a `trip_members` row; `ne(tripMembers.userId, organizerId)` excludes them anyway. Banned members still show. The viewer sees themselves in the list if they are a member.
- Coupling: `edit-organized-trip-button.tsx` also calls GET /api/trips/[id]: it ignores the new field but triggers one extra query per click (acceptable). `trip-detail.test.ts` mocks `@/data/trips` with an explicit factory, so the new export must be added there. `data/trips.ts` and `shared/types.ts` are shared files: tell the colleague.
- Learnings: mock `@/db/client`; wrap `verifiedExpr` in an outer `sql` and SQL-capture the qualified correlation; run the new SQL on local Postgres (read-only) before gate 2; no JS `Date` in raw sql; `data-track="trip-participant"`; never stage `server-app/src/data/trips.ts.fixed`, `session-workspace/` or `server-app/.env.example`.

## Shared identifiers
- `server-app/src/shared/types.ts`: `export type TripParticipant = { id: string; name: string; image: string | null; verified: boolean; travelStyles: TravelStyle[] }`; `PublicTripResponse = { trip: FeedTrip; isOwner: boolean; participants?: TripParticipant[] }`.
- `server-app/src/data/trips.ts`: `export async function getTripParticipants(tripId: string, organizerId: string): Promise<TripParticipant[]>`.
- `server-admin/src/components/trips/trip-participants.tsx`: `export function TripParticipants({ participants }: { participants: TripParticipant[] })`.
- i18n: `trip.participants` ("Participants"), `trip.noParticipants` ("No one has joined yet").
- `data-track="trip-participant"`; link to `/organizers/${p.id}` with `prefetch={false}`.

## Tasks
- [x] T1 Type and data function · files: `server-app/src/shared/types.ts`, `server-app/src/data/trips.ts` (name inline `firstName || ' ' || left(lastName,1) || '.'` as in `feedColumns`; `travelStyles: (row.travelStyles ?? []) as TravelStyle[]`; `orderBy(asc(tripMembers.joinedAt), asc(tripMembers.userId))`, `.limit(50)`) · tests: `trips.sql.test.ts` "getTripParticipants SQL" (1 query; contains `"identity_verifications"."user_id" = "user"."id"`, `"traveler_profiles"."user_id" = "user"."id"`, `"trip_members"."trip_id" = $`, `"trip_members"."user_id" <> $`, `order by "trip_members"."joined_at" asc, "trip_members"."user_id" asc`, `limit $`; no `= "id"`, `"email"`, `"phone"`, `"address"`, `"birth_date"`, `"gender"`); `trips.public.test.ts`: null styles → `[]`, output keys exactly id/name/image/verified/travelStyles, zero rows → `[]`.
- [x] T2 Handler · files: `server-app/src/app/api/trips/[id]/route.ts` (when `session`, `participants = await getTripParticipants(id, found.organizerId)`, spread `...(participants && { participants })`), `server-app/src/test/api/trip-detail.test.ts` (mock factory + braced `beforeEach` reset) · tests: anonymous → not called, no `participants` key; logged in → called with `(ID, "org-1")`, body has the list; empty → `participants: []`; with participants the text has no `organizerId` top-level, `org-1` or `email`; null trip → 404, not called; existing 7 tests unchanged.
- [x] T3 UI · files: new `server-admin/src/components/trips/trip-participants.tsx`, `server-admin/src/app/(main)/trips/[id]/page.tsx` (render after the organizer block when `participants` is defined), 7 `messages/*.json` · heading `text-sm font-medium text-primary`; empty → muted `noParticipants`; else `ul` of `Link` (UserAvatar, name, VerifiedBadge, style chips only when non-empty, chips as on `/organizers/[id]`) · tests: parity and messages tests green.

## Verification
- `pnpm check`, then `pnpm build && pnpm e2e` (no DB-backed e2e).
- Read-only SQL on local `tripshare` (host confirmed localhost): `getTripParticipants` for a trip with members and one without; order by join time, `[]` styles without profile, boolean `verified`.
- Browser (local production build): logged in as alex, a trip with members shows "Participants" with avatar, "Ana P."-style names, badges, styles, links to `/organizers/<id>`, no organizer; a trip without members shows the empty line; `ro` translated; logged out the page is as before and the API has no `participants` key; "Organizer + N joined" unchanged.

## Open questions
None.

## Run notes
- REVIEW: README row for GET /api/trips/[id] outdated, link name read all style chips, a test name overclaimed → fixed directly (README row, aria-label, test renamed).
