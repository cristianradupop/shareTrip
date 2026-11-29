# Scoped member and request counts (load test optimization 1)

Source: specs/load-test-72k/report.md, sections 6-7 (EXPLAIN on 72k trips, 2026-11-29).

## Problem

Six data functions in `server-app/src/data/trips.ts` join `joinedCounts` / `pendingCounts`, subqueries that `GROUP BY` the whole `trip_members` (193k rows on the load DB) and `trip_requests` tables on every call, even when only 1-240 trips are returned. The feed also reads and sorts every visible trip because no index matches its `(created_at desc, id desc)` order. At 300 users these queries hold the 3 DB connections and cap the app at ~15 page views/s.

## Behaviour

- Given any input, when `getFeed` (anonymous, signed in, cursor page, city filter), `getTripsSince`, `getSuggestedTrips`, `getOrganizerTrips`, `getOrganizerTripForEdit` or `getOrganizerStats` runs, then it returns exactly the same JSON as before the change (same rows, order, field values, including `joined`, `pending`, `full`, `viewerState`, stats totals).
- Given the load DB (`tripshare_load`), when each of those statements runs under `EXPLAIN (ANALYZE, BUFFERS)`, then none shows a Seq Scan on `trip_members` or `trip_requests`, and each is faster than its "before" timing in `load/results/explain.txt`.
- Given the anonymous first feed page, when it runs on the load DB, then the plan uses the new partial index on `trips (created_at desc, id desc) where status in ('active','full')` instead of reading and sorting all visible trips.
- Given `getOrganizerStats`, then its totals are computed from that organizer's trips only (one indexed pass), with the same numbers as before.
- Given the module, then `joinedCounts` and `pendingCounts` (whole-table subqueries) no longer exist in `trips.ts`.

## Out of scope

Pagination of `/joiner/trips` and `/organizer`; `countUnread`; photo resizing; caching; a city-specific feed index (added only if EXPLAIN after the change shows the city feed still slow); dropping `trips_created_at_idx` (admin trips list uses it).

## Constraints

- ADR 0003: migration 0006 is additive (one `CREATE INDEX`), generated with `pnpm db:generate`, never hand-edited; plain `CREATE INDEX` accepted (human, 2026-11-29).
- ADR 0005: server-app only; API shapes in `server-app/src/shared` unchanged.
- Learnings: mocked `@/db/client` never runs SQL, so equivalence is proven on real Postgres (`tripshare_load` and `tripshare`) with a temporary old-vs-new comparison script (not committed); no Date in raw `sql`; no bound params in `GROUP BY`.
- Agents may apply the migration to the local `tripshare` and `tripshare_load` only, never live (human, 2026-11-29).
- Success is structural (no whole-table scans, index used, every statement faster); the k6 `PROFILE=base` rerun is mandatory but informative only; its numbers are appended to `specs/load-test-72k/report.md`. Raw EXPLAIN outputs are not committed.
- Work starts after PR #42 is merged, on `perf/feed-scoped-counts` rebased on `main`.

## Open questions

None.
