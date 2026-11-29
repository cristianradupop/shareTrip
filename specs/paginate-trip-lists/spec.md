# Paginated trip lists (load test optimization 2)

Source: specs/load-test-72k/report.md, sections 6-8 (2026-11-29). After optimization 1 the bottleneck under 300 users moved to Node CPU rendering large server pages.

## Problem

`/joiner/trips` renders every membership (~640-720 per load-test user: TTFB 1.6 s idle, 455 KB HTML), `/organizer/trips` renders all 240 trips, and `/joiner/requests` all ~333 requests. The `/joiner` dashboard and the `/joiner/trips/[id]` detail page download the same full lists to show 2+3 cards or to find one trip. `/api/joiner/trips` and `/api/organizer/trips` are unbounded without parameters.

## Behaviour

- Given `/joiner/trips`, when it renders, then it shows one page of 12 trips with an "Upcoming" view (default: not cancelled and departure ≥ today, departure asc, id asc) and a "Past" view (departure < today or cancelled, most recent first, id tiebreak), selected by `?when=upcoming|past`, numbered pages via `?page=N`, Previous/Next and "page x of N".
- Given `/organizer/trips`, when it renders, then it shows 12 trips per page ordered `created_at desc, id desc`, with `?page=N`, Previous/Next and "x of N"; the `/organizer` dashboard keeps its 6-card preview in the same order.
- Given `/joiner/requests`, when it renders, then it shows 12 requests per page ordered `created_at desc, trip_id desc`, with `?page=N`.
- Given an organizer edits a trip or decides a request on page N, when the page refreshes, then page N re-renders with current data.
- Given `?page` beyond the last page (or invalid), then the page shows the empty state with a link to the first page (no error).
- Given the `/joiner` dashboard, when it renders, then "Your next trips" comes from the first 2 upcoming trips, suggestions are unchanged, and "Upcoming adventures" is an exact SQL count from `/api/joiner/overview` (same rule as today: not cancelled, departure ≥ today UTC); it no longer downloads the full lists.
- Given `/joiner/trips/[id]`, when it renders, then it reads one trip through a new `GET /api/joiner/trips/[id]` that returns the caller's own request or membership for that trip (404 otherwise, same as today's visibility), without downloading the full lists.
- Given `GET /api/joiner/trips`, `/api/organizer/trips` (and the requests list it serves) without parameters, then they return one default page (12), never the full list; an explicit limit is capped at 100; responses carry what the UI needs to show "x of N".
- Given a user with no trips at all, then `/joiner/trips` still shows the existing example trips (total = 0 only, never on an empty later page).

## Out of scope

Infinite scroll / "load more"; a new index (only if EXPLAIN on tripshare_load shows a problem); removing the example trips; `countUnread`, photos, city cache (later optimizations).

## Constraints

- ADR 0005: server-admin keeps no DB; every endpoint calls `requireApiUser`; the detail endpoint checks ownership in the handler. ADR 0003: no migration expected.
- Learnings: stable total order before paging (add `id` / `trip_id` tiebreaks; old-vs-new comparison of the first page vs the old full list on tripshare_load and the demo DB); no Date in raw sql; mocked db never runs SQL, so verify SQL on real Postgres; correlated subqueries in single-table selects stay wrapped in sql``.
- Page size 12; default page when no params; max limit 100. Update `load/scenarios.js` (k6) to the paged API and add `/organizer/trips` and `/joiner/requests` to `load/page-metrics.cjs`.
- Success: idle page metrics on tripshare_load with `/joiner/trips` HTML ≤ 50 KB and TTFB clearly below 1.6 s; k6 `PROFILE=base` rerun recorded as report §9, informative only.
- Joiner zone owned by this developer (confirmed 2026-11-28).

## Open questions

None.
