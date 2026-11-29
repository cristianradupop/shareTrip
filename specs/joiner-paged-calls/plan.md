# Plan: Joiner — remove the unpaged /api/joiner/trips call (issue #44)

Spec: [spec.md](spec.md) · Status: approved 2026-11-29

## Approach
Remove the unpaged branch of `GET /api/joiner/trips` and replace each use of it with a bounded call.
- **The route** (`server-app/src/app/api/joiner/trips/route.ts`), after `requireApiUser`:
  - `list` other than `trips|requests|suggested` (missing included) gives 400 "Unknown list".
  - `limit` is a positive int parsed with `Number.parseInt`, capped at 50 by a route-local `MAX_PREVIEW = 50` (same as the organizer precedent).
  - `list=suggested` without a valid limit gives 400 "Missing limit". Otherwise `{ suggestedTrips }` from `getSuggestedTrips(uid, limit)`.
  - `list=trips` with a limit needs `when=upcoming`, otherwise 400 "Unknown filter". It returns `{ trips }` from `getUpcomingJoinerTrips`.
  - `list=requests` with a limit returns `{ requests }` from `getRecentJoinerRequests`.
  - Without a valid limit, the paged forms behave exactly as in PR #45 (`when` ignored).
- **New `GET /api/joiner/trips/[id]`**: `requireApiUser`, then a `z.guid()` check (404 "Trip not found"), then `getJoinerTripDetail(id, uid)`. It returns `{ trip }` with `Cache-Control: private, no-store`, like `api/trips/[id]`.
- **Overview**: `getJoinerOverview` adds `upcoming` from the same membership query, joined to `trips`, as `count(*) filter (where status <> 'cancelled' and departure_date >= todayIso())`. The `user_id` index plus the `trips` primary key serve it, and the FK cascade keeps `trips` equal to the old count.
- **server-admin**: the dashboard reads the overview and the two previews in parallel. It fetches suggestions only when the upcoming preview is empty, with `.catch(() => ({ suggestedTrips: [] }))` like the unread call. The detail page uses `apiFetch` and `notFound()` on 404 (precedent `(main)/trips/[id]/page.tsx`).

## Options considered
- Trips preview without `when` falling back to "all trips": the spec doesn't need it and it adds one more behaviour to test. Rejected; it returns 400 instead.
- A shared `parseLimit` in `shared/pagination.ts`: tidier, but it touches a shared file for 2 callers. Rejected; I kept the check inline in the route.
- Suggestions always fetched in parallel: one round trip fewer for users with an empty state, but most users have upcoming trips, so it wastes a query each time. Rejected; I chose the conditional fetch.
- Detail query: reusing `viewerColumns({ id: joinerId, gender: null })` for `isMember`/`requestStatus` (chosen) instead of new subqueries. `viewerColumns` already runs in a two-table select, so the correlated subqueries keep their table names.

## Risks and assumptions
- **ADR 0007**:
  - The previews are exempt from paging (`limit` ≤ 50, no PageMeta).
  - Every ORDER BY ends with a unique key. Upcoming trips: `departure_date asc, id asc`. Requests: `created_at desc, trip_id desc`. Suggestions: unchanged.
  - The paged forms are unchanged.
- **ADR 0005**: server-admin still reads only through `apiGet`/`apiFetch`. Both handlers call `requireApiUser` first. The detail page's ownership check happens in SQL (the caller must have a request or a membership).
- **ADR 0003**: no migration.
- **Shared file**: `server-app/src/shared/types.ts` changes, and the PR stays small.
  - `JoinerTripDetail` moves there verbatim from `server-admin/src/lib/joiner.ts`.
  - `JoinerTripsResponse` is removed last (T4).
- **Deploy skew**, which ADR 0007 accepts: an old server-admin against a new server-app gets a 400, so `/joiner` and the detail page show the error boundary. A new server-admin against an old server-app gets unfiltered trips, a missing `upcoming` count and a detail-page 404.
  - For this change, deploying server-admin first is gentler than ADR 0007's "server-app first". Tell the human; Hobby auto-deploys both anyway.
- **Behaviour**: the detail page keeps cancelled and past trips (the old list had no filter). It shows the real cover and avatar for member-only trips; that difference is intended.
- **Learnings**:
  - Mock `@/db/client` in every new test.
  - The mocked DB never runs SQL, so prove the new SQL on `tripshare` (UTC) and `tripshare_load` (T6).
  - No `Date` in raw `sql`: only the `todayIso()` string is bound.
  - Correlated subqueries: the detail query joins `user`, so the stripping problem doesn't apply. The upcoming filter uses drizzle operators (`ne`, `gte`).
  - Handler tests assert payloads and calls, not counts of `state.*`.
  - e2e: add nothing, since any well-formed detail id reaches the DB. Unit tests cover the 404s.
- **Coupling**: `server-app/README.md` endpoint table (row L56, a new `[id]` row, overview `upcoming`), `load-explain.ts`, `load/scenarios.js`, `load/page-metrics.cjs`, the test-plan guide and `report.md`.
- **Do not commit**: `server-app/src/data/trips.ts.fixed`, `session-workspace/`, `specs/joiner-dashboard-enhancements/`, and the `*.old.tmp.ts` and driver files.
- **Unverified**:
  - Whether k6 v2.4.0 can select a scenario from the CLI. I plan an env var, which works either way.
  - The PR #47 files on `perf/paginate-trip-lists` (I have no git access). The coder reads them with `git show perf/paginate-trip-lists:<path>` and adapts them to the names below.

## Tasks
Shared identifiers (everyone uses exactly these):
- **Types** (`shared/types.ts`):
  - `JoinerOverview = { trips: number; upcoming: number; requests: {...} }`
  - `JoinerTripsPreview = { trips: JoinerTrip[] }`
  - `JoinerRequestsPreview = { requests: JoinerRequest[] }`
  - `SuggestedTripsResponse = { suggestedTrips: FeedTrip[] }`
  - `JoinerTripDetail` (fields as in `lib/joiner.ts` today)
  - `JoinerTripDetailResponse = { trip: JoinerTripDetail }`
- **Data functions**:
  - `getUpcomingJoinerTrips(joinerId: string, limit: number): Promise<JoinerTrip[]>` in `trips.ts`
  - `getRecentJoinerRequests(joinerId: string, limit: number): Promise<JoinerRequest[]>` in `requests.ts`
  - `getJoinerTripDetail(tripId: string, joinerId: string): Promise<JoinerTripDetail | null>` in `trips.ts`
  - `toJoinerTripDetail(row: JoinerTripDetailRow): JoinerTripDetail | null`, exported from `trips.ts`. The row is the detail fields plus `status`, `isMember: boolean` and `requestStatus: RequestStatus | null`. With no request and no membership it returns null. `myStatus = requestStatus ?? "approved"`. `tripStatus = isMember ? status : null`.
- **Errors**: "Unknown list", "Unknown filter", "Missing limit" (all 400); "Trip not found" (404).
- **URLs**: `?list=trips&when=upcoming&limit=2`, `?list=requests&limit=3`, `?list=suggested&limit=3`.
- **k6**: env `SCENARIOS`; names `GET /api/joiner/trips?list=requests&limit` and `GET /api/joiner/trips?list=trips`.
- **page-metrics**: env `PAGES`; label `/joiner/trips/[id]`.

Tasks:
- [x] **T1 (server-app) Types and data layer, add only.**
  - Files: `server-app/src/shared/types.ts`, `server-app/src/data/trips.ts`, `server-app/src/data/requests.ts`.
  - Tests, `pnpm test:file server-app/src/data/trips.sql.test.ts`:
    - `getUpcomingJoinerTrips` SQL contains `<> 'cancelled'` (or `!=` via `ne`), `"trips"."departure_date" >= $`, `order by "trips"."departure_date" asc, "trips"."id" asc` and `limit $`.
    - `getRecentJoinerRequests` contains `order by "trip_requests"."created_at" desc, "trip_requests"."trip_id" desc`.
    - `getJoinerTripDetail` contains `exists (select 1 from "trip_members"` and `"trips"."id" = $`.
    - `getJoinerOverview` (2 statements, so add a multi-query helper) has a `count(*) filter (where` over the join with `trips`.
  - Tests, new `server-app/src/data/joiner-trip-detail.test.ts` (mocks `@/db/client`): `toJoinerTripDetail` handles request only (`tripStatus` null), member only (approved, real photo and avatar), member plus request, and neither (null).
  - Done when: the tests are green and `pnpm typecheck` passes (old functions still present).
- [x] **T2 (server-app) Routes, removal, explain script.**
  - Files: `api/joiner/trips/route.ts`, new `api/joiner/trips/[id]/route.ts`, `data/{trips,requests}.ts` (delete `getJoinerTrips` and `getJoinerRequests`), `scripts/load-explain.ts`, `server-app/README.md`.
  - load-explain cases: replace the old ones with `getJoinerTripsPage`, `getUpcomingJoinerTrips(…,2)`, `getRecentJoinerRequests(…,3)`, `getJoinerRequestsPage` and `getJoinerTripDetail`, the last for one requested trip and one member-only trip of `load0`, found with `explainer` queries.
  - Tests, `server-app/src/test/api/joiner-read.test.ts`:
    - Replace the legacy describe.
    - Previews return the shape with no PageMeta.
    - `limit=999` is called with 50.
    - `list=trips&limit=2` without `when` gives 400, and so does `when=past`.
    - `list=suggested` without a limit gives 400.
    - No `list` gives 400 "Unknown list" and nothing is read.
    - The overview passes `upcoming` through.
    - Detail: 401 before any read; 404 for `not-a-uuid` with no read; 404 when the mock returns null; 200 `{ trip }` called with `(id, "session-user")`, and `?userId` is ignored.
  - Done when: `pnpm test` is green, and grep finds no `getJoinerTrips(`/`getJoinerRequests(` in `server-app`.
- [x] **T3 (server-admin) Dashboard** (needs T1's types only).
  - Files: `server-admin/src/app/(joiner)/joiner/page.tsx`.
  - Behaviour: "Upcoming adventures" shows `overview.upcoming`. `hasRequested` = `overview.trips > 0 || pending + approved + declined > 0`. Suggestions show only when the preview is empty. The markup stays unchanged.
  - Tests: none (Server Component). Typecheck, and the UI pass in T6.
  - Done when: no call to `/api/joiner/trips` without `list` remains in server-admin.
- [x] **T4 (server-admin) Detail page and cleanup.**
  - Files: `server-admin/src/app/(joiner)/joiner/trips/[id]/page.tsx` (`apiFetch(\`/api/joiner/trips/${encodeURIComponent(id)}\`)`, 404 to `notFound()`, any other non-OK throws), `server-admin/src/lib/joiner.ts` (drop `findJoinerTrip` and the local `JoinerTripDetail`), `server-admin/src/lib/joiner.test.ts` (drop the `findJoinerTrip` describe, L105-161).
  - Last step, after T3: remove `JoinerTripsResponse` from `types.ts`.
  - Done when: `pnpm check` is green and grep for `JoinerTripsResponse|findJoinerTrip` is empty outside `specs/`.
- [x] **T5 Load tooling and guide.**
  - Files:
    - `load/scenarios.js`: build `options.scenarios` filtered by `__ENV.SCENARIOS` (comma list; unset means all five). S2 gets ids from `?list=requests&limit=50` and `?list=trips&size=50` (new NAMES, old one removed), and adds a check `rows ≤ 50` on both.
    - `load/page-metrics.cjs`: resolve one detail id via `fetch(BASE + "/api/joiner/trips?list=requests&limit=1", { headers: { cookie } })`, add a `{ path, label: "/joiner/trips/[id]" }` entry, add an optional `PAGES` filter on the labels, and print the label.
    - `specs/load-test-72k/test-plan.md`: the PR #47 section "Cum verifici tu rezultatele, pas cu pas", in Romanian, adapted to `?page&size` and the new calls.
  - Done when: `k6 run -e SCENARIOS=joiner scenarios.js` (smoke) passes every check.
- [x] **T6 Verify and report** (the Verification steps below). Files: `specs/load-test-72k/report.md`, a new "After: joiner paged calls (#44)" section. Done when: the success criteria in the spec are met and recorded.

## Verification
1. `pnpm check`, then `pnpm build && pnpm e2e`.
2. **Old vs new**:
   - `git show main:server-app/src/data/trips.ts > server-app/src/data/trips.old.tmp.ts`, and the same for `requests.ts`.
   - Copy `findJoinerTrip` from `git show main:server-admin/src/lib/joiner.ts` into the driver `server-app/scripts/compare-joiner.tmp.ts`. The driver refuses a non-localhost DB host.
   - Per user (`load0`, `load1`, `load50` on load; `alex`, `andrei` on tripshare), compare:
     - `getUpcomingJoinerTrips(u, 2|50)` against `old.getJoinerTrips(u)` filtered (status ≠ cancelled, departure ≥ today UTC) and sliced to N.
     - `getRecentJoinerRequests(u, 3|50)` against `oldReq.getJoinerRequests(u)` sliced to N. Old requests had no tie-break, so a tie on `created_at` is not a regression; also check against `getJoinerRequestsPage` items.
     - `overview.upcoming` against the old JS count; the other overview fields against the old overview.
     - For every id in old requests ∪ trips (up to 200): `getJoinerTripDetail` against old `findJoinerTrip`. Member-only rows may differ only in `photoUrl` and `organizerImage`, and those must equal the real `trips.photo_url` and `user.image`. A foreign trip id and a random uuid must give null.
   - From `server-app/`: `pnpm exec tsx --conditions=react-server --env-file=.env.load scripts/compare-joiner.tmp.ts`, then again with `--env-file=.env.local`. Delete the temp files afterwards.
3. **EXPLAIN**:
   - Run `pnpm exec tsx --conditions=react-server --env-file=.env.load scripts/load-explain.ts > ../load/results/explain-44.txt`.
   - Expect no Seq Scan on `trip_members`/`trip_requests`, and each new statement in single-digit ms.
4. **k6, joiner only**:
   - Start servers as in test-plan §7 (server-app with `.env.load` on :3001, server-admin on :3000).
   - `cd load && k6 run -e SCENARIOS=joiner scenarios.js` (smoke), then `k6 run -e PROFILE=base -e SCENARIOS=joiner scenarios.js` (90 VUs).
   - Expect p95 under 1 s for `page /joiner` and `page /joiner/trips/[id]`, the `rows ≤ 50` checks at 100 %, and 0 % failed requests.
5. **page-metrics**: `PAGES=/joiner,/joiner/trips/[id] LABEL=after-44 node load/page-metrics.cjs`, idle and during the k6 base run.
6. **UI pass** (`pnpm dev` on local tripshare):
   - As `andrei`: the dashboard's counts, next 2 trips, 3 requests and quick guide match the main build. Open a requested trip's detail and a member-only trip's detail (real cover).
   - As `alex`: empty state with suggestions if alex has no upcoming trips.
   - `/joiner/trips/<foreign uuid>` and `/joiner/trips/not-a-uuid` both show the 404 page.
   - The server-app log shows no `/api/joiner/trips` call without `list`.
7. **report.md rows**:
   - `GET /api/joiner/trips` (unpaged) p50/p95, before (17.7 s / 21.2 s) vs removed.
   - The new calls' p50/p95.
   - `page /joiner` and `page /joiner/trips/[id]` p95 before/after.
   - EXPLAIN ms per new statement.
   - LCP/TTFB for both pages.
   - Max rows per joiner response.

## Open questions
- [nice] Deploy order: for this change a server-admin-first deploy degrades gracefully, while server-app-first (ADR 0007's advice) crashes `/joiner` for up to a minute. Accept either, as the spec does. Recommended: note it in the PR and don't change the ADR.
- [nice] I chose 400 for `list=suggested` without a limit and for `list=trips&limit` without `when=upcoming` myself. Reject them in review if you prefer defaults.

## Run notes
- PLAN: the Playwright MCP cannot start here (no Chrome) → the UI pass (Verification 6) runs with a Playwright script on the bundled Chromium, against `next start` builds on `tripshare_load` (users load0…) and `tripshare` (andrei/alex), as in earlier specs.
- REVIEW: APPROVE with 1 warning (detail SQL test did not pin the ownership correlation) → one round: correlation asserted, types.ts diff minimized, README note on invalid limit.
- VERIFY T6: k6 joiner base p95 /joiner 2.18 s, /joiner/trips/[id] 2.19 s vs target < 1 s → cause measured: countUnread holds the 3-connection pool (92 sightings / 90 s); out of scope (optimization 3); recorded in report, decision left to the human at gate 2.
