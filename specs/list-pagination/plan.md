# Plan: List pagination

Spec: [spec.md](spec.md) · Status: approved 2026-11-29

## Approach
I add one pure helper module, `server-app/src/shared/pagination.ts`, re-exported from `shared/index.ts`. Every server-app handler and every server-admin page uses it to parse and clamp `page`/`size`.
- `PAGE_SIZES=[10,15,20,50] as const`, `type PageSize`, `DEFAULT_PAGE_SIZE=10`, `MAX_PAGE=10_000`.
- `parsePaging(page: string|null|undefined, size: string|null|undefined): Paging`. Page must match `/^\d+$/` and be ≥1, otherwise it is 1; it is capped at MAX_PAGE. Size must be exactly one of PAGE_SIZES, otherwise it is 10.
- `pageMeta(page, size, total): PageMeta` clamps to the last page, with `pages = max(1, ceil(total/size))`.
- Types: `Paging = {page:number; size:PageSize}` and `PageMeta = Paging & {total:number; pages:number}`.

Offset lists return `{ <items>, ...PageMeta }`. Each data function runs the count and the rows in parallel and re-queries only when the page is past the end. Every ORDER BY ends with a unique key.

The feed stays keyset: the API only gains `size`, and the client keeps a stack of cursors. The UI gets one presentational `ListPagination` plus a URL wrapper `UrlPagination`, both in `server-admin/src/components/list-pagination.tsx`. A short ADR 0007 and a CLAUDE.md line make this the rule for every new list.

## Options considered
- Feed A, offset `?page`: deep pages lose `trips_feed_idx`, and a new trip shifts the pages so items skip or repeat. That breaks the public-feed-home constraint. Rejected.
- Feed B, before/after cursors with the API returning `prevCursor` and `hasPrev`: needs a reversed ASC query plus a new response shape and more SQL to check on real Postgres. Rejected as larger.
- Feed C, a client cursor stack with the API unchanged apart from `size` (chosen). Next always uses the shown page's `nextCursor`, so going forward never skips or repeats. Previous re-reads that page's stored start cursor. Risk: going Previous back to page 1 can show trips posted in the meantime. That is acceptable, and it is what Refresh does anyway.
- Dialog: slicing on the client was rejected because the server would still return unbounded rows. Chosen: server params per section.

## Risks and assumptions
- ADR 0005: paging is parsed only in server-app, after `requireApiUser`/`requireApiAdmin`. server-admin only forwards the params. No conflict. ADR 0006: no new cookie or storage, so `/privacy` does not change.
- Backward compatibility, with response shapes named for parallel work:
  - `/api/organizer/trips?limit=n` keeps returning the legacy `{trips}`. The limit cap drops from 100 to 50 to meet the 50-row rule, and the README is updated.
  - `/api/organizer/trips` with no `limit` is paged: `{trips,...PageMeta}`.
  - `/api/joiner/trips` with no `list` param is unchanged. The joiner dashboard and `/joiner/trips/[id]` (`findJoinerTrip`) need the full list, and both are out of scope. This leaves an unbounded legacy call, flagged as a follow-up.
  - `/api/joiner/trips?list=trips|requests&page&size` returns `{trips|requests,...PageMeta}`. Any other `list` value returns 400.
- Shapes that change:
  - `/api/admin/trips` replaces `pageSize` with `size`/`pages`, and `admin-read.test.ts` is updated.
  - `/api/admin/events?view&page&size` returns `{events,...PageMeta}`. `EVENTS_LIMIT` is removed.
  - `/api/organizer/trips/[id]/requests?pendingPage&pendingSize&membersPage&membersSize` returns `{pending, members, pendingMeta: PageMeta, membersMeta: PageMeta}`. The section headings use `meta.total`.
  - `/api/feed?size=` uses `getFeed({...,size})`. `FEED_PAGE_SIZE` is removed and `feed.test.ts` drops its mock.
- New data functions, all returning `{items,...PageMeta}`: `getOrganizerTripsPage(id, Paging)`, `getJoinerTripsPage(id, Paging)`, `getJoinerRequestsPage(id, Paging)`.
- Changed signatures: `listUsers({q,page,size,sort})`, `listAllTrips({q,status,page,size})`, `listEvents(view, Paging)`, `listTripPeople(tripId, today, {pending: Paging, members: Paging})`.
- I'm assuming the feed keeps its paging in component state, not in the URL (the city filter is already component state). The spec only names URL state for the organizer and joiner lists, and the admin lists already use the URL.
- Page or size changes use `router.push(href, {scroll:false})` so browser Back works (`users-table` currently uses `replace`), then scroll the list (`listId`) into view. The search form keeps `replace` and drops `page`.
- An empty list shows the empty state and no pagination bar (my call).
- `/joiner/requests` today counts pending requests from the full list. It will read `overview.requests.pending` from the existing `/api/joiner/overview`.
- Joiner zone (Anca): only `joiner/trips/page.tsx` and `joiner/requests/page.tsx` change, plus the handler and data. The PR must call this out. `server-app/src/shared` is a shared file, so the shared change stays small.
- Learnings that apply:
  - id tie-break: `listUsers` gets `id` after both sorts and `getOrganizerTrips` gets `desc(id)`. That also closes the open question in learnings. Pending people get `userId` after `createdAt`, members get `userId` after `joinedAt`, and joiner requests get `tripId`.
  - Mock `@/db/client` in every new data or handler test.
  - Don't assert exact `state.updates` counts.
  - New SQL runs once against the local `tripshare` Postgres before gate 2.
  - No JS `Date` in raw `sql`.
  - Correlated subqueries stay wrapped (`joinedExpr`, `pendingOpen`).
  - The feed `since` comes only from a page-1 response, never from later pages.
  - Not affected: `.desc().nullsFirst()` (no new index; existing indexes cover the counts on `trips_organizer_idx`, `trip_members_user_idx`, `trip_requests_*` and `audit_events_*_created_idx`), and the backfill-script rule (no migration).
- Unverified: the fake-chain API in `server-app/src/data/*.test.ts` for asserting offset and orderBy (`audit.test.ts` reads `seen.limit`).

## Tasks
- [x] T1 Shared paging helpers · files: `server-app/src/shared/pagination.ts`, `server-app/src/shared/index.ts`, `server-app/src/shared/types.ts` (response types `AdminUsersResponse`, `AdminTripsResponse`, `AdminEventsResponse`, `OrganizerTripsPage`, `JoinerTripsPage`, `JoinerRequestsPage`, `TripPeopleResponse`) · tests: `server-app/src/shared/pagination.test.ts`: size "7"/"abc"/null give 10 and "50" gives 50; page "0"/"-1"/"x"/"2abc" give 1; a huge page gives 10000; `pageMeta` past the end gives the last page; total 0 gives page 1 of 1 · done when: `pnpm test:file` passes and server-admin imports it from `server-app/shared`.
- [x] T2 Shared UI · files: `server-admin/src/components/list-pagination.tsx` (`ListPagination({size, hasPrev, hasNext, onPrev, onNext, onSizeChange, summary?: {page,pages,total}, busy?})`: "Per page" Select (`components/ui/select.tsx`) on the left; Previous/Next on the right with aria-labels "Previous page"/"Next page"; summary text "Page X of Y · N results"; `UrlPagination({meta: PageMeta, summary?: boolean, listId: string})`), `server-admin/src/lib/pagination.ts` (`pagingHref(pathname, search: string, next: Paging): string`, keeps other params and always sets both `page` and `size`) · tests: `server-admin/src/lib/pagination.test.ts` (keeps `q`/`status`, replaces page/size, a size change sends page 1) · done when: `pnpm typecheck` passes.
- [x] T3 Admin lists · files: `server-app/src/data/{users,admin,audit}.ts`, `server-app/src/app/api/admin/{users,trips,events}/route.ts`, `server-admin/src/app/admin/{page,trips/page,activity/page,account-history/page,audit-log/page}.tsx`, `server-admin/src/components/admin/{users-table,trips-table}.tsx` (old Prev/Next removed) · tests: `server-app/src/test/api/{users-list,admin-read}.test.ts` (size parsed and clamped, PageMeta shape, past-the-end page clamped, events no longer capped at 300), `server-app/src/data/{audit,admin}.test.ts` (limit = size, offset, id tie-break) · done when: the three event pages page through all of history with the summary and the "Latest 300" text is gone.
- [x] T4 Organizer My Trips and dialog · files: `server-app/src/data/{trips,requests}.ts`, `server-app/src/app/api/organizer/trips/route.ts`, `.../trips/[id]/requests/route.ts`, `server-admin/src/app/(organizer)/organizer/trips/page.tsx`, `server-admin/src/components/trips/trip-requests-dialog.tsx` (two `ListPagination` bars in component state; reload keeps the current pages after approve/decline) · tests: new `server-app/src/test/api/organizer-trips.test.ts` (`limit=6` returns the legacy shape, limit capped at 50, no params gives page 1 size 10 with meta), `server-app/src/test/api/join.test.ts` (section params and meta) · done when: `?page=2&size=15` survives a reload and the dashboard still shows 6.
- [x] T5 Joiner lists (minimal) · files: `server-app/src/app/api/joiner/trips/route.ts`, `server-app/src/data/{trips,requests}.ts`, `server-admin/src/app/(joiner)/joiner/{trips,requests}/page.tsx` · tests: `server-app/src/test/api/joiner-read.test.ts` (`list=trips`/`list=requests` paged shape, no `list` gives the legacy shape unchanged, bad `list` gives 400) · done when: both pages page with URL state and the dashboard and `[id]` page still work.
- [x] T6 Feed Previous/Next · files: `server-app/src/data/trips.ts` (`getFeed` size), `server-app/src/app/api/feed/route.ts`, `server-admin/src/lib/feed-state.ts`, `server-admin/src/components/trips/feed-client.tsx`, `server-admin/src/app/(main)/page.tsx` · state `{trips, pageCursor, prevCursors, nextCursor, size, gen, city, since, error}` · actions `reset{city}`, `sizeChanged{size}`, `next`, `prev`, `toFirstPage`, `pageLoaded{gen,page}` (replaces the list), `failed`, `tripPatched` · Refresh calls `/api/feed/since` for the toast and highlight, then `toFirstPage`; the IntersectionObserver and the "Load more"/"seen all" text are removed · tests: `server-admin/src/lib/feed-state.test.ts` rewritten (stack push/pop, size or city goes to page 1, `since` only from a page-1 load, stale `gen` ignored), `server-app/src/test/api/feed.test.ts` (size passed, invalid size gives 10, at most 50) · done when: the feed shows 10 cards with working Previous/Next.
- [x] T7 Rule and docs · files: `docs/adr/0007-list-pagination.md` (offset plus PageMeta for counted lists, keyset plus cursor stack for the feed, sizes 10/15/20/50, a unique tie-break key), a CLAUDE.md line under UI pointing to `parsePaging`/`pageMeta` and `ListPagination`/`UrlPagination`, the endpoint table in `server-app/README.md` · done when: the docs match the shipped API.

## Verification
- `pnpm check`, then `pnpm build && pnpm e2e`.
- Run the new SQL once against the local `tripshare` database (`listEvents`, `getOrganizerTripsPage`, `getJoinerRequestsPage`, `listTripPeople`, `getFeed` with `size`), using the tsx eval from learnings.
- Run `pnpm dev` and check, logged in as `alex` (and `andrei` for join requests):
  - home: Per page 10→50 goes back to page 1, Next scrolls to the top of the list, Previous is disabled on page 1, Refresh goes to page 1;
  - `/organizer/trips?page=2&size=15` survives a reload and browser Back works;
  - the dialog sections page independently;
  - `/joiner/trips` and `/joiner/requests` page with URL state;
  - the admin pages are read-only (no admin password), so check them with unit tests or the live read-only setup;
  - `?size=7&page=abc` gives page 1 with 10 items, and `page=999` gives the last page.

## Open questions
- [nice] Should the home feed also put page and size in the URL (`/?size=20`)? The plan keeps them in component state, like the city filter.
- [nice] Should an empty list hide the bar? The plan hides it; the spec only covers lists that fit on one page.
- [nice] Unpaged `/api/joiner/trips` is still unbounded for the dashboard and `/joiner/trips/[id]`. Follow-up issue for Anca?

## Run notes
- IMPLEMENT T5: coder counted pending requests from the current page only (banner) → sent back to use /api/joiner/overview as the plan said
- REVIEW: UrlPagination defaulted summary=true so non-admin lists and the dialog showed totals (spec: admin only); feed bar vanished while loading → fix round 1 (summary default false, bar kept while loading, ADR deploy wording)
