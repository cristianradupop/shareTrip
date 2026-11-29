# Plan: Paginated trip lists (load test optimization 2)

Spec: [spec.md](spec.md) · Status: approved 2026-11-29

## Approach
Use LIMIT/OFFSET page-number paging (page size 12, limit capped at 100, page capped at 10 000) for three lists, each with a strict total order and a separate exact `count(*)` statement run in `Promise.all`. The count is separate so a page past the end still knows `total` and `pageCount`. Every list response carries `PageInfo = { total, page, limit, pageCount }`, where `pageCount = max(1, ceil(total/limit))`.
- `GET /api/joiner/trips` serves memberships only, with `?when=upcoming|past`. Suggestions come only when `suggested=1` is passed.
- Requests move to a new `GET /api/joiner/requests`.
- `/api/joiner/overview` gains an exact `upcoming` count.
- A new `GET /api/joiner/trips/[id]` returns one trip with exactly the fields of today's `findJoinerTrip`.
- server-admin pages read `?page`/`?when` from the async `searchParams` and render a server-side `<Link>` pager.

## Options considered
- Keep one `/api/joiner/trips` with two page cursors (trips + requests). Every page would run every query, and the response gets confusing. Rejected.
- Split requests into `/api/joiner/requests`. Chosen: each page pays only for its own list, and it is the same ADR 0005 pattern (`requireApiUser`).
- Get the total from `count(*) over()` in one statement. A page past the end returns no rows, so no total, and the spec's empty state and the "examples only when total=0" rule need it. Rejected.
- Keyset cursor (like the feed). It cannot give "page x of N" or numbered pages. Rejected.

## Risks and assumptions
- **ADR 0005:** server-admin keeps no DB access. All new or changed handlers call `requireApiUser` first, and the ids come from the session.
  - The detail endpoint returns 404 (`jsonError("Trip not found", 404)`) for a non-uuid id (checked with `z.uuid()`, as the other `[id]` routes do) and when the caller has neither a request nor a membership. Example ids like `example-1` therefore still give a 404 page.
- **ADR 0003:** no schema change, no migration.
- **Breaking contract:** `/api/joiner/trips` drops `requests`, and the organizer response gains fields (additive). Both Vercel projects deploy together, so for a minute an old server-admin can call a new server-app and `/joiner/requests` would 500. Accepted for this course project.
- **Dashboard inputs keep their meaning:**
  - `hasRequested = overview.trips > 0 || pending + approved + declined > 0`, which is identical to today.
  - Suggestions show when the upcoming page is empty, which means the same as `upcoming.length === 0` today.
  - The `/joiner/requests` banner reads `overview.requests.pending` (same scope as today's JS filter).
- **Detail mirrors `findJoinerTrip` exactly**, including `photoUrl` and `organizerImage` being null for a membership without a request row, and `tripStatus` only when the caller is a member. This is behaviour-preserving, not a fix.
- **Past view** is the exact complement of upcoming (`status` and `departure_date` are NOT NULL), so `counts.past = all - upcoming`.
- **Next 16:** `searchParams` is a Promise. Use `PageProps<"/joiner/trips">` and `await searchParams` as in `server-admin/src/app/admin/trips/page.tsx`; values are `string | string[] | undefined`. `typedRoutes` is off, so string hrefs are fine. I did not reread `node_modules/next/dist/docs`; the coder reads the page.js reference before T5.
- **Refresh:** `router.refresh()` (EditTripButton, TripRequestsDialog) re-renders the current URL, so page N stays page N. A trip created from page 2 appears on page 1.
- **"HTML ≤ 50 KB" baseline:** the 455 KB in report §2 is `totalKB` (all resources), not the HTML document. T7 adds an `htmlKB` column.
- **Learnings:**
  - Mock `@/db/client` in every new test.
  - No `Date` in raw `sql`: only `todayIso()` strings, inside drizzle operators.
  - Run the new SQL on real Postgres (`tripshare` in UTC, and `tripshare_load`).
  - Wrap correlated subqueries (`requestStatus`/`isMember` in the detail select) in an outer `sql```.
  - Stable order: `id`/`trip_id` tiebreaks. This resolves the open learning about `getOrganizerTrips`.
  - No GROUP BY, so no bound-param issue.
  - Handler tests sign in as the mocked user and do not assert on `state.*` counts.
  - Never migrate the `postgres` DB (no migration here anyway).
- **Coupling:**
  - `server-app/README.md` endpoint table.
  - `trips.sql.test.ts`: the `getOrganizerTrips` case now emits 2 statements.
  - `authz.test.ts` gets 2 new routes.
  - `load-explain.ts` call signatures change.
  - `load/scenarios.js` names and ids, `load/page-metrics.cjs`.
  - `server-admin/src/lib/joiner.ts` and `joiner.test.ts`: remove `findJoinerTrip` and the local `JoinerTripDetail`.
- **Strays:** do not commit `server-app/src/data/trips.ts.fixed`, `session-workspace/` or `*.old.tmp.ts`.
- **Unverified:** that `sessions.json[0]` (load0) has more than 12 trips in both views (the report says ~640).

### Shapes fixed by the tests (accepted 2026-11-29)
- `toJoinerTripDetail(row)` takes `{ id, destinationCity, destinationCountry, departureDate, returnDate, organizerName, organizerImage, photoUrl, tripStatus, requestStatus: "pending"|"approved"|"declined"|null, isMember: boolean }`; it and `getJoinerTripDetail` are exported from `@/data/trips`; `getJoinerRequests` stays in `@/data/requests`.
- `getJoinerTrips` returns `{ trips, counts: { upcoming, past } }` and the handler sets `total = counts[when]`; `getJoinerRequests` returns `{ requests, total }`; `getOrganizerTrips` returns `{ trips, total }`.
- Handlers pass `{ when, page, limit }` / `{ page, limit }` as the second argument; `getSuggestedTrips(userId, 3)` unchanged.

## Tasks
**Shared identifiers** (every coder and tester uses these names):
- **`server-app/src/shared/paging.ts`**, re-exported from `shared/index.ts`:
  - `LIST_PAGE_SIZE = 12`, `LIST_MAX_LIMIT = 100`, `LIST_MAX_PAGE = 10_000`
  - `type PageInfo = { total: number; page: number; limit: number; pageCount: number }`
  - `type JoinerTripsWhen = "upcoming" | "past"`
  - `parsePaging(sp: URLSearchParams): { page; limit; offset }`: invalid or missing page gives 1, invalid or missing limit gives 12, limit > 100 gives 100
  - `parseWhen(v: string | null | undefined): JoinerTripsWhen`: default `"upcoming"`
  - `pageInfo(total, page, limit): PageInfo`
- **`server-app/src/shared/types.ts`:**
  - `JoinerOverview` gains `upcoming: number`
  - `JoinerTripsPage = PageInfo & { when: JoinerTripsWhen; counts: { upcoming: number; past: number }; trips: JoinerTrip[]; suggestedTrips?: FeedTrip[] }`
  - `JoinerRequestsResponse = PageInfo & { requests: JoinerRequest[] }`
  - `OrganizerTripsResponse = PageInfo & { trips: OrganizerTrip[] }`
  - `JoinerTripDetail` moves here unchanged from `server-admin/src/lib/joiner.ts`
  - `JoinerTripDetailResponse = { trip: JoinerTripDetail }`
  - the old `JoinerTripsResponse` is deleted in T6
- **Data signatures:**
  - `getOrganizerTrips(organizerId, { page, limit }) → { trips, total }`
  - `getJoinerTrips(joinerId, { when, page, limit }) → { trips, counts }`
  - `getJoinerTripCounts(joinerId) → { all, upcoming }`, used by `getJoinerOverview` too
  - `getJoinerRequests(joinerId, { page, limit }) → { requests, total }`
  - `getJoinerTripDetail(tripId, joinerId) → JoinerTripDetail | null`
  - `toJoinerTripDetail(row)` (pure)
- **Orders:**
  - organizer: `created_at desc, id desc`
  - upcoming: `departure_date asc, id asc`
  - past: `departure_date desc, id desc`
  - requests: `trip_requests.created_at desc, trip_id desc`
- **UI:** `server-admin/src/lib/paging.ts` exports:
  - `parsePageParam(v): number | null`: missing gives 1; not a positive integer ≤ 10 000 gives null, which renders the empty state
  - `pageHref(path, { page, when? })`: omits page=1 and when=upcoming
  - `pageWindow(page, pageCount): (number | "gap")[]`

  The component is `ListPager({ path, page, pageCount, when? })` in `server-admin/src/components/list-pager.tsx`: Previous, numbered pages, "Page x of N", Next. It is hidden when `pageCount ≤ 1`.

Parallel tracks: T1 first, then T2 → T3 (server-app) alongside T4 → T5 → T6 (server-admin), then T7 after T3, then T8.

- [x] T1 Shared paging contract and types · files: `server-app/src/shared/{paging.ts,types.ts,index.ts}` · tests: `server-app/src/shared/paging.test.ts` (defaults; caps at 100 and 10 000; invalid or negative values give defaults; offset = (page-1)*limit; pageCount for 0, 12, 13 gives 1, 1, 2; parseWhen) · done when: `pnpm test:file server-app/src/shared/paging.test.ts` is green and `pnpm typecheck` is green (old type still present).
- [x] T2 Paged data functions · files: `server-app/src/data/trips.ts`, `server-app/src/data/requests.ts`, `server-app/scripts/load-explain.ts` (signatures only) · tests:
  - new `server-app/src/data/joiner-paging.sql.test.ts`, using the `drizzle.mock` logger pattern from `trips.sql.test.ts`, asserts on the captured SQL:
    - each list has `order by` with the tiebreak, plus `limit $` and `offset $`
    - there is a separate `count(*)` statement
    - the upcoming filter is `<> 'cancelled'` and `>= $`, and past uses ` or `
    - the detail SQL keeps the qualified `"trip_requests"."trip_id" = "trips"."id"`
  - `toJoinerTripDetail` cases ported from `joiner.test.ts:105` (request in each status, member only, member + request, neither gives null)
  - update the `getOrganizerTrips` case in `trips.sql.test.ts` to pick the rows statement
  - done when: `pnpm test` is green and `getOrganizerTrips` orders by `created_at desc, id desc` (grep).
- [x] T3 Handlers and README · files: `server-app/src/app/api/joiner/trips/route.ts`, new `api/joiner/requests/route.ts`, new `api/joiner/trips/[id]/route.ts`, `api/organizer/trips/route.ts`, `server-app/README.md` · tests:
  - rewrite `server-app/src/test/api/joiner-read.test.ts`:
    - default page is 12 with no params
    - `?limit=500` is passed as 100
    - `when=past` is passed through
    - `suggested=1` is the only case that calls `getSuggestedTrips`
    - the response has `PageInfo`, `counts` and `when`
    - requests are paged
    - detail: 200 for own trip, 404 for non-uuid, 404 when null
    - session id is used, never `?userId`
    - 401 before any query
  - new `server-app/src/test/api/organizer-trips.test.ts`: default 12, cap 100, `?page=2` passes offset 12, response shape
  - add both new routes to `authz.test.ts`
  - done when: `pnpm check` is green.
- [x] T4 Pager helper and component · files: `server-admin/src/lib/paging.ts`, `server-admin/src/components/list-pager.tsx` · tests: `server-admin/src/lib/paging.test.ts` (`parsePageParam`: missing gives 1; "0", "-1", "abc", "2.5" and array give null; `pageHref` omits defaults; `pageWindow` at the edges) · done when: tests are green.
- [x] T5 Organizer pages and joiner requests page · files: `(organizer)/organizer/trips/page.tsx`, `(organizer)/organizer/page.tsx` (type only, keeps `?limit=6`), `(joiner)/joiner/requests/page.tsx` (paged list plus `overview.requests.pending` banner) · tests: covered by T4 helpers · done when: `?page=2` shows trips 13-24; an out-of-range or invalid page shows "Nothing on this page" plus a "Go to first page" link; `pnpm typecheck` is green.
- [x] T6 Joiner trips page, dashboard and detail, then remove the old type · files: `(joiner)/joiner/trips/page.tsx`, `(joiner)/joiner/page.tsx`, `(joiner)/joiner/trips/[id]/page.tsx`, `server-admin/src/lib/joiner.ts` + `joiner.test.ts`, `server-app/src/shared/types.ts` · details:
  - Trips page: Upcoming/Past tabs as Links (`aria-current`, page reset to 1).
  - Example trips show only when `counts.upcoming + counts.past === 0` and page is 1. An empty Upcoming view with past trips links to Past.
  - Dashboard calls `/api/joiner/trips?when=upcoming&limit=2&suggested=1` and `/api/joiner/requests?limit=3`, and shows `overview.upcoming`.
  - Detail page uses `apiFetch`: 404 calls `notFound()`, any other non-ok status throws.
  - tests: remove the `findJoinerTrip` cases (moved in T2).
  - done when: `pnpm check` is green and `JoinerTripsResponse` and `findJoinerTrip` are gone (grep).
- [x] T7 Load tooling · files: `load/scenarios.js`, `load/page-metrics.cjs`, `server-app/scripts/load-explain.ts` · details:
  - S2 calls `/api/joiner/trips` and the new `GET /api/joiner/requests` (added to `NAMES`) and takes detail ids from both.
  - S3 reads `data.trips` from the paged response.
  - PAGES gains `/organizer/trips` and `/joiner/requests`, plus an `htmlKB` metric (encodedDataLength of the Document request) and `htmlRawKB` (decoded `res.body()` length).
  - New EXPLAIN cases: upcoming p1, past p1, upcoming deep page, requests p1, organizer p1 and p20, detail, overview.
  - done when: `k6 run load/scenarios.js` (smoke) passes the checks.
- [x] T8 Verify and write report §9 · files: `specs/load-test-72k/report.md` · done when: the Verification steps below are recorded in "## 9. După optimizarea 2: paginare" (Romanian, same table style as §8).

## Verification
1. **Gates:** `pnpm check`, then `pnpm build && pnpm e2e`.
2. **Old vs new comparison.** Create the old modules:
   - `git show main:server-app/src/data/trips.ts > server-app/src/data/trips.old.tmp.ts`
   - the same for `requests.ts`
   - `git show main:server-admin/src/lib/joiner.ts > server-app/scripts/joiner.old.tmp.ts`

   The driver is `C:\Users\proca\AppData\Local\Temp\claude\857bc54f3f96ff7b\4c0dd122-c1be-405a-9940-bd8bce26f98a\scratchpad\compare-paging.ts` (move it under `server-app/scripts/` if the aliases fail). Run it from `server-app/` with `pnpm exec tsx --conditions=react-server --env-file=.env.load <driver>`, then again with `.env.local` (tripshare: alex, andrei). Per user (load0, plus one user with 0 trips, alex, andrei):
   - the new page 1 equals the first 12 of the old full list after filtering and re-sorting in JS by the new key
   - totals and counts equal the old lengths
   - all pages concatenated equal the old set (no duplicates, none missing)
   - `overview.upcoming` equals the old dashboard JS filter
   - `getJoinerTripDetail` deep-equals the old `findJoinerTrip` for a request in each status, a member-only trip, a foreign trip and a random uuid

   Any ms-tie in `created_at` is reported as a pre-existing tie, not a regression. Delete the `*.old.tmp.ts` files afterwards.
3. **EXPLAIN:** `pnpm exec tsx --conditions=react-server --env-file=.env.load scripts/load-explain.ts > ../load/results/explain-paging.txt`. Expect no Seq Scan on `trip_members`, `trip_requests` or `trips`, and every new statement under ~10 ms. Add an index only if this shows a problem (per the spec).
4. **Page metrics (idle):** `pnpm build && pnpm start` on tripshare_load, then `LABEL=idle-paging node load/page-metrics.cjs`. `/joiner/trips` must have `htmlKB` ≤ 50 and TTFB clearly below 1.6 s. Record all 7 pages.
5. **UI pass** (Playwright MCP, local, alex/andrei; record and restore any trip that gets edited):
   - pager links, "Page x of N", Previous/Next disabled at the ends
   - Upcoming/Past tabs reset the page
   - `?page=999` and `?page=abc` show the empty state with a link to page 1
   - a user with no trips sees the examples on page 1 only
   - organizer: edit a trip and decide a request on page 2; page 2 re-renders with the new data
   - dashboard shows 2 next trips, 3 requests and the upcoming count; the detail page shows a 404 for a foreign trip
6. **k6** `PROFILE=base` rerun as in §8 (informative), then write report §9.

## Open questions
- Resolved 2026-11-29 (human): the 50 KB criterion is judged on the transferred size (`htmlKB`); `htmlRawKB` is reported too.

## Run notes
- PLAN: the Playwright MCP cannot start here (no Chrome), and `server-app/.env.local` now points at the local `tripshare` DB, not live Supabase → the UI pass (Verification 5) runs with a Playwright script on the bundled Chromium against `tripshare_load` (`next start` with `.env.load`), as in specs/joiner-dashboard-ui and specs/trip-chat.
- IMPLEMENT T1: JoinerOverview.upcoming left getJoinerOverview failing typecheck until T2 → folded the real count into T2 instead of a stub.
- IMPLEMENT T4: ListPager prop is named `basePath` (plan said `path`) → T5/T6 use `basePath`.
- IMPLEMENT T2: drizzle drops `offset 0`, so page 1 had a different SQL shape than the test expected → coder added server-app/src/data/offset.ts (`pageOffset`, bound param with an `as unknown as number` cast); flagged for review.
- VERIFY: page-metrics timed out (120 s) on the first /organizer/trips visit under Slow 4G + 4x CPU; without throttling the page loads in 0.25 s with 12 cards and no pending request → first-time next/image optimization of 12 large originals; rerun with warm image cache.
- REVIEW: APPROVE with 2 warnings (offset value not asserted; empty state without first-page link when total = 0 on page > 1) → one fix round: params asserted, out-of-range rule `page === null || (page > 1 && items.length === 0)`, offset.ts cast removed (page 1 omits OFFSET), parsePaging no longer returns offset, README overview row.
