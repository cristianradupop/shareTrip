# Plan: Scoped member and request counts (load test optimization 1)

Spec: [spec.md](spec.md) · Status: approved 2026-11-29

## Approach
In `server-app/src/data/trips.ts`, replace the two whole-table `GROUP BY` subqueries with correlated scalar subqueries that count only one trip's rows. Remove all six `leftJoin(joinedCounts|pendingCounts)` calls.
```ts
const joinedExpr = sql<number>`(select count(*) from ${tripMembers} where ${tripMembers.tripId} = ${trips.id})`.mapWith(Number);
const pendingOpen = () => sql`case when ${trips.status} <> 'cancelled' and ${trips.departureDate} >= ${todayIso()} then (select count(*) from ${tripRequests} where ${tripRequests.tripId} = ${trips.id} and ${tripRequests.status} = 'pending') else 0 end`;
```
- `getOrganizerStats` keeps its single aggregate over `where organizer_id = $1` (an index scan on `trips_organizer_idx`). `participants` becomes `coalesce(sum(<joinedExpr subquery>),0)` and `pendingRequests` becomes `coalesce(sum(<pendingOpen()>),0)`. There is no join and no GROUP BY, so each trip costs two PK/index probes.
- Add the partial index `trips_feed_idx` on `trips (created_at DESC NULLS FIRST, id DESC NULLS FIRST) WHERE status in ('active','full')` (migration 0006). The feed's `ORDER BY created_at desc, id desc` (implicitly NULLS FIRST) then becomes an ordered index scan that stops after LIMIT 21.

## Options considered
- Correlated scalar subquery in the SELECT list (chosen). It matches the existing `viewerColumns` pattern. Because it is in the target list, Postgres evaluates it after Sort/Limit, so the city feed (Sort over ~542 rows) still probes only 21 times. Risk: none beyond what EXPLAIN will show (`SubPlan` loops = rows returned).
- `LEFT JOIN LATERAL (select count(*) ...)`: same results, but it sits below the Sort, so it runs for every candidate row (542 on the city feed, every row on the organizer list). Rejected.
- Stats as 2 separate scoped subqueries (`trip_members join trips where organizer_id=$1`): just as fast, but it duplicates the pending rule. Rejected in favour of reusing `joinedExpr`/`pendingOpen()`.
- Index columns: ascending `(created_at, id)` scanned backward would also work. I chose `.desc().nullsFirst()` because it matches the spec's index definition literally.

## Risks and assumptions
- **Verified pitfall:** drizzle `.desc()` alone keeps `nulls: "last"` (`drizzle-orm/pg-core/columns/common.js:76`), and drizzle-kit then emits `DESC NULLS LAST` (`drizzle-kit/api.js:15006`). That does not match `ORDER BY ... DESC` (NULLS FIRST), and Postgres does not relax this for NOT NULL columns, so the index would go unused. Use `t.createdAt.desc().nullsFirst(), t.id.desc().nullsFirst()`.
- **Partial predicate:** the index uses `.where(sql\`${t.status} in ('active','full')\`)` with literal values. Keep the feed WHERE as `inArray(trips.status, ["active","full"])` (as now in `visibleConditions` and `getSuggestedTrips`).
  - Do not rewrite it as `status <> 'cancelled'`: the planner cannot prove that implies the index predicate.
  - The predicate is proven because postgres.js with `prepare: false` uses unnamed statements, which get custom plans with the bound values folded (`'{active,full}'::trip_status[]`, as in explain.txt line 27). A generic prepared plan could not prove it.
- `todayIso()` must stay evaluated per call: `pendingOpen()` stays a function, and `joinedExpr` has no date so it can stay a constant.
- **Types are unchanged:** `count(*)` gives bigint, `sum` gives numeric, and both are mapped with `mapWith(Number)`, as before. An aggregate without GROUP BY always returns one row; keep the `?? fallback` (the existing test covers it).
- `getSuggestedTrips` before showed a Seq Scan on `trip_members_1`, probably the `joined_counts` alias. If a Seq Scan remains after the change (from the NOT EXISTS anti-joins), report it rather than rewrite (see Open questions).
- **ADR 0003:** migration 0006 is additive (one plain CREATE INDEX), generated with `pnpm db:generate` and never hand-edited (`drizzle/` is hook-protected). The generated SQL, meta snapshot and journal are committed; `pnpm db:check` runs in CI.
- **ADR 0005:** server-app only, `src/shared` untouched, route tests unaffected (they mock the data module).
- **Learnings that apply:**
  - Mock `@/db/client` in every new test that imports `trips.ts`.
  - Mocked SQL never runs, so prove equivalence on real Postgres: `tripshare` (UTC) and `tripshare_load`.
  - No `Date` in raw `sql`: only the `todayIso()` string is bound.
  - No bound params in `GROUP BY`: the new SQL has no GROUP BY.
  - Never migrate the `postgres` database.
- **Coupling:** schema, then migration 0006 + `drizzle/meta`. Also extend `load-explain.ts` with 2 cases and append to `report.md`. Nothing else changes.
- **Untracked stray files:** `server-app/src/data/trips.ts.fixed`, `session-workspace/` and `load/` must not be committed.
- **Unverified:** I could not read `load-explain.ts`, `seed-load.ts`, `report.md` or `load/scenarios.js` (I have no git access, and those files are not in the working tree). Their invocations below are marked unverified.

## Tasks
Shared identifiers: index `trips_feed_idx`; test files `server-app/src/db/schema/trips.test.ts` and `server-app/src/data/trips.sql.test.ts`; SQL fragment `(select count(*) from "trip_members" where "trip_members"."trip_id" = "trips"."id")`.

- [x] T1 Add `getTripsSince` and `getOrganizerTripForEdit` cases to the load EXPLAIN script, then capture a fresh "before" baseline on `tripshare_load` with the old code and no index.
  - files: `server-app/scripts/load-explain.ts`
  - tests: none (script)
  - done when: the before output (not committed) has sections for all six functions (the four getFeed variants count as getFeed).
- [x] T2 Add the partial index to the schema and generate migration 0006.
  - files: `server-app/src/db/schema/trips.ts`, generated `server-app/drizzle/0006_*.sql` + meta
  - tests: `schema/trips.test.ts` uses `getTableConfig(trips).indexes` to find `trips_feed_idx`. It checks columns `created_at`, `id`, each with `indexConfig` `{order:"desc", nulls:"first"}`, and that `.config.where` is defined. It also checks `trips_created_at_idx` still exists.
  - done when: the generated SQL reads `CREATE INDEX "trips_feed_idx" ON "trips" USING btree ("created_at" DESC NULLS FIRST,"id" DESC NULLS FIRST) WHERE ... in ('active','full')`, and `pnpm db:check` passes.
- [x] T3 Switch the six functions to scoped counts, as in Approach.
  - files: `server-app/src/data/trips.ts`
  - tests: `trips.sql.test.ts` mocks `@/db/client` with `drizzle.mock({ logger: { logQuery } })` from `drizzle-orm/postgres-js`. `logQuery` is called before `client.unsafe`, so swallow the rejection and assert on the captured text.
    - For each of `getFeed` (anon, viewer, cursor, city), `getTripsSince`, `getSuggestedTrips`, `getOrganizerTrips`, `getOrganizerTripForEdit` and `getOrganizerStats`: no `joined_counts`, `pending_counts` or `group by`, and the SQL contains the shared fragment.
    - Organizer queries contain the pending subquery with `'pending'`.
    - The stats query contains `"trips"."organizer_id" = $`.
    - The existing `trips.test.ts` still passes.
  - done when: `joinedCounts`/`pendingCounts` are gone (grep), and `pnpm check` is green.
- [x] T4 Prove equivalence and the plans on local DBs (Verification 1-3).
  - files: none committed
  - done when: JSON is identical on both DBs; `after` shows no Seq Scan on `trip_members`/`trip_requests`, anon page 1 uses `trips_feed_idx`, and every statement is faster than before.
- [x] T5 Run k6 base + page-metrics, then append an "After: scoped counts (2026-11-29)" section to the report.
  - files: `specs/load-test-72k/report.md`
  - done when: the section has a before/after timing table per statement, plan changes, k6 req/s, p95 and page metrics.

## Verification
1. **Migrate.** Check the target first by printing only host and database:
   - `node -e "require('dotenv').config({path:'server-app/.env.local'});const u=new URL(process.env.DIRECT_URL);console.log(u.host+u.pathname)"` must print `localhost:5432/tripshare`, otherwise stop.
   - Then `pnpm db:migrate`.
   - For load (unverified: `drizzle.config.ts` calls dotenv `config({path:".env.local"})`, and dotenv does not override a pre-set var by default): set `DIRECT_URL` from `server-app/.env.load` in the shell, repeat the host print (must show `/tripshare_load`), then `pnpm db:migrate`, then unset it.
   - On each DB, `\d trips` shows `trips_feed_idx`.
2. **Equivalence.** Copy the old module next to the new one:
   - `git show main:server-app/src/data/trips.ts > server-app/src/data/trips.old.tmp.ts`
   - The driver is `C:\Users\proca\AppData\Local\Temp\claude\857bc54f3f96ff7b\4c0dd122-c1be-405a-9940-bd8bce26f98a\scratchpad\compare-scoped.ts`. It imports both modules, calls every function with the same inputs in one process, and diffs `JSON.stringify`. If the `@/` aliases fail to resolve from the scratchpad, place it temporarily under `server-app/scripts/`.
   - Inputs: anon feed pages 1-3 via cursor, city filter, signed-in viewer (users with memberships and pending/declined requests), `getTripsSince` (since = createdAt of the 30th feed row), `getSuggestedTrips` for 3 joiners. Organizers: one with many trips, one with cancelled/past trips with pending requests, one with 0 trips. `getOrganizerTripForEdit` for an own trip and a foreign trip (null).
   - From `server-app/`: `pnpm exec tsx --conditions=react-server --env-file=.env.load <driver>`, then again with `--env-file=.env.local` (tripshare: alex, andrei).
   - Delete both temp files afterwards.
3. **Plans.** Run `load-explain.ts` before and after with the invocation in `report.md` (unverified, roughly `pnpm exec tsx --conditions=react-server --env-file=.env.load scripts/load-explain.ts`). Check the spec criteria per statement against the T1 baseline and `load/results/explain.txt`.
4. **Load.** Rerun k6 `PROFILE=base` and page-metrics exactly as recorded in `report.md` (informative only).
5. `pnpm check` and `pnpm build`.

## Open questions
- [nice] If `getSuggestedTrips` still shows a Seq Scan on `trip_members`/`trip_requests` from its NOT EXISTS anti-joins after the change, accept it (out of the spec's intent) or rewrite them in this PR? Recommended: report the plan and let the human decide; do not widen scope silently.

## Run notes
- PLAN: verification step 1 prints DIRECT_URL from `.env.local`, which the permission system blocks (secrets) → migrate `tripshare` with `pnpm db:migrate` (its `.env.local` already points at local tripshare, confirmed earlier via the app connection) and `tripshare_load` with `server-app/scripts/setup-load-db.ts` (refuses non-local hosts, applies every migration).
- VERIFY T4: equivalence script found 2 diffs in getOrganizerTrips(limit 3) on the demo DB → not a regression: 3 trips share one created_at and both old and new order only by created_at (pre-existing nondeterminism; unlimited lists identical).
- REVIEW: APPROVE with suggestions → one round: pendingOpen() wraps itself in sql`` (stays correlated if used as a top-level field), index test asserts the rendered predicate, load-explain guard.
