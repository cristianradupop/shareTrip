# Joiner: remove the unpaged /api/joiner/trips call (issue #44)

Source: https://github.com/cristianradupop/shareTrip/issues/44 · builds on PR #45 / ADR 0007 (list pagination) · load test context: specs/load-test-72k.

## Problem

`GET /api/joiner/trips` without `?list=` returns every joiner trip and request with no limit (~640 trips per load-test user; p50 17.7 s under 300 users in report §3). The `/joiner` dashboard uses it to show 2 next trips, 3 recent requests, suggestions and the upcoming count, and `/joiner/trips/[id]` uses it (`findJoinerTrip`) to find one trip.

## Behaviour

- Given `/api/joiner/trips?list=trips&when=upcoming&limit=N`, then it returns `{ trips }`: at most N (cap 50) of the caller's trips that are not cancelled and depart on or after today (UTC), ordered by departure asc, id asc; no PageMeta (ADR 0007 preview exemption, like `/api/organizer/trips?limit=`).
- Given `?list=requests&limit=N`, then `{ requests }`: the caller's newest N (cap 50) requests, `created_at desc, trip_id desc`. Given `?list=suggested&limit=N`, then `{ suggestedTrips }`: the same rule as today's `getSuggestedTrips`, cap 50.
- Given the existing paged forms (`?list=trips|requests&page&size`), then they behave exactly as in PR #45.
- Given `/api/joiner/trips` without `list` (or an unknown `list`), then 400 "Unknown list"; `getJoinerTrips`, `getJoinerRequests` (unpaged) and `JoinerTripsResponse` are removed.
- Given `/api/joiner/overview`, then it also returns an exact `upcoming` count (not cancelled, departure ≥ today UTC); `trips` keeps counting all memberships.
- Given the `/joiner` dashboard, then it reads the overview (counts incl. `upcoming`), the upcoming preview (limit 2), the requests preview (limit 3) and suggestions (limit 3, shown only when there is no upcoming trip); "Upcoming adventures" shows `overview.upcoming`; quick-guide `hasRequested` = `overview.trips > 0 || pending + approved + declined > 0`. What the user sees is unchanged.
- Given `GET /api/joiner/trips/[id]`, then it calls `requireApiUser` first, returns 404 for a non-uuid id, an unknown trip or a trip where the caller has neither a request nor a membership, and otherwise `{ trip }` with the same fields as today's `findJoinerTrip` (incl. "Your status": pending/approved/declined, member-only → approved, trip status for members), except that the cover photo and the organizer avatar are always the real ones (today they are null for a member without a request row).
- Given `/joiner/trips/[id]`, then it reads that endpoint (404 → not found page); `findJoinerTrip` is removed.
- Given the load tooling, then `load/scenarios.js` (S2 joiner), `server-app/scripts/load-explain.ts` and `load/page-metrics.cjs` use the new calls, and `specs/load-test-72k/test-plan.md` contains the "Cum verifici tu rezultatele, pas cu pas" guide adapted to `?page&size`.

## Out of scope

`/joiner/trips` page ordering or Upcoming/Past tabs (Cristian's page; a separate issue is opened); other optimizations (countUnread, photos, cities cache, inbox size).

## Constraints

- ADR 0007: counted lists use parsePaging/pageMeta; previews use `limit`, max 50; every ORDER BY ends with a unique key. ADR 0005: server-admin no DB; every handler `requireApiUser` first. No migration (ADR 0003).
- Learnings: mocked db never runs SQL → verify on real Postgres (`tripshare` UTC, `tripshare_load`); no Date in raw sql; correlated subqueries wrapped in an outer sql``; drizzle omits OFFSET 0.
- Deploy skew: removing the unpaged branch can break `/joiner` for up to a minute while the two Vercel projects deploy (accepted, as in ADR 0007; deploy server-app first when possible).
- Success on tripshare_load: EXPLAIN of the new statements; k6 S2 (joiner) scenario with p95 of `page /joiner` and `page /joiner/trips/[id]` under 1 s and no joiner API response over 50 rows; before/after rows in specs/load-test-72k/report.md.
- PR #47 (ours, perf/paginate-trip-lists) is closed when this PR opens, with a link to it and to PR #45. Joiner zone owned by Anca (confirmed 2026-11-28).

## Open questions

None.
