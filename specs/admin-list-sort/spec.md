# Admin list sort (A-Z / Z-A arrows)

Source: request in chat, 2026-11-30

## Problem

The admin lists (users, trips, and the three event lists) always show newest first, so finding a person, a city or the history of one account means paging through. The admin wants two small arrows above each list to sort it alphabetically, ascending or descending.

## Behaviour

- Given the admin lists Users (`/admin`), Trips (`/admin/trips`), Audit log, Activity and Account history, when they render, then each shows two small icon buttons above the table, in the toolbar next to search/filters: A-Z (ascending) and Z-A (descending). The analytics top-N tables are unchanged.
- Given no arrow is active, then the list keeps today's order (newest first) and neither arrow is highlighted.
- Given the admin clicks A-Z (or Z-A), then the whole list (server side, across all pages) is sorted, the clicked arrow is highlighted, the URL gets `sort=asc` (or `sort=desc`), and the list goes to page 1.
- Given an arrow is active, when the admin clicks the same arrow again, then the sort is removed (`sort` dropped from the URL), the list returns to newest first, page 1. Clicking the other arrow switches direction.
- The sort survives refresh, back/forward and a shared link, and combines with the current search (`q`), status filter and page size; changing search or filter keeps the sort.
- Sort keys: Users = first name, then last name (as shown, "First Last"); Trips = destination city, then country; event lists = the subject shown in the Account / Trip column (the account or trip the event is about); rows with the same subject stay newest first.
- Case-insensitive (`lower()`); accented letters follow the database's default collation (no migration).
- Rows with an empty sort key always go last, in both directions.
- Every sorted ORDER BY ends with a unique tie-break (id), so paging is stable (ADR 0007).
- An unknown `sort` value is ignored (treated as no sort), never an error.

## Out of scope

- Sorting by other columns, multi-column sort UI, sorting the analytics tables.
- Proper Romanian collation / `unaccent`.

## Constraints

- ADR 0007: server-side paging with `parsePaging` / `pageMeta` / `UrlPagination`; list state in the URL; unique final ORDER BY key.
- Learnings: text sort with `lower()` + id tie-break; run new SQL on real Postgres before gate 2 (the mocked db never executes it); no JS `Date` in raw `sql`; wrap correlated subqueries used in select/order in an outer sql``.
- ADR 0005: sorting logic in server-app; the UI only sets the URL.

## Open questions

- None.
