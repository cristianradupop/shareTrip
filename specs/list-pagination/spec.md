# List pagination

Source: human request, 2026-11-29 (chat)

## Problem

Lists in the app either load without bound (organizer My Trips, joiner My Trips ~640 trips/user at 1.6 s TTFB, join requests, trip members dialog), stop at a hard cap (admin Activity / Account history / Audit log: "Latest 300"), use infinite scroll (home feed, 20 at a time), or page with a fixed size of 10 (admin Accounts, admin Trips). The human wants one consistent pattern: 10 items by default, Previous/Next below the list, and a page-size selector with 10, 15, 20, 50, on every current and future list.

## Behaviour

- Given any list in scope, when it loads with no params, then it shows at most 10 items, with one bar below: "Per page: [10 ▾]" on the left, Previous / Next on the right.
- Given the page-size selector, when the user picks 10, 15, 20 or 50, then the list shows that many items and goes back to page 1.
- Given Next, when there are more items, then the next page shows and the view scrolls to the top of the list; Previous does the reverse.
- Given page 1, then Previous is disabled; given the last page, then Next is disabled; given everything fits on one page, both are shown disabled and the selector stays visible.
- Given a list page with URL state, when the page or size changes, then the URL carries `?page=<n>&size=<n>` (other params such as `?q=` kept), a reload shows the same page, and browser Back returns to the previous page.
- Given an invalid `size` (e.g. 7, abc), then size falls back to 10; given `page` < 1 or non-numeric, then page 1; given `page` past the end, then the last existing page (admin behaviour today). The API applies the same clamping and never returns more than 50 rows.
- Admin lists (Accounts, Trips, Activity, Account history, Audit log) also show "Page X of Y · N results"; the other lists show only Previous/Next (no total count).
- Home feed: infinite scroll / "Load more" is replaced by Previous/Next pages; Refresh and the new-trips alert stay and both go to page 1.
- Admin Activity, Account history and Audit log page through the whole history; the 300-event cap and the "Latest 300" text go away.
- Organizer My Trips, joiner My Trips and joiner Requests page with URL state.
- The organizer members / pending-requests dialog has separate pagination per section, in component state (no URL).
- Lists in scope: home feed; admin Accounts, Trips, Activity, Account history, Audit log; organizer My Trips; organizer members/requests dialog; joiner My Trips; joiner Requests.

## Out of scope

- Previews and top-N lists: organizer dashboard "My Trips" (6), joiner suggested trips (3), admin Analytics tables (top 10), Statistics.
- Chat: conversation list / inbox and messages inside a conversation (messages keep loading older ones on scroll, 100 at a time).
- Remembering the page size across lists (cookie/localStorage).

## Constraints

- One shared pagination component in server-admin and one shared parse/clamp helper for `page`/`size` (allowed sizes 10, 15, 20, 50; default 10), used by every list; a rule in CLAUDE.md (or a short ADR) that every new list uses them.
- ADR 0005: server-admin has no DB; each server-app handler authorizes first (`requireApiUser`/`requireApiAdmin`). Paging params are validated in server-app, never trusted from the client.
- docs/learnings.md: any ORDER BY used with limit/offset needs an id tie-break (listUsers and getOrganizerTrips lack one); descending index columns need `.desc().nullsFirst()`; correlated subqueries wrapped in `sql```; new SQL must run against real Postgres; no JS Date in raw sql.
- specs/feed-scoped-counts: the feed keeps `inArray(status)` and the (created_at DESC, id DESC) order so `trips_feed_idx` applies; joined/pending counts stay correlated subqueries.
- specs/public-feed-home: keyset was chosen over offset because of microsecond timestamps; any feed paging must not skip or repeat trips.
- Joiner zone files belong to the other developer (Anca): keep changes there minimal and call them out in the PR. `server-app/src/shared` is a shared file: small change.
- Backward-compatible API: callers that don't send `page`/`size` (e.g. organizer dashboard `?limit=6`) keep working.

## Open questions

- None.
