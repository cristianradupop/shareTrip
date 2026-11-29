# 0007 List pagination

Status: accepted 2026-11-29 · Source: specs/list-pagination

## Context

Lists were capped ad hoc ("latest 300", fixed pages of 20, "Load more") or unbounded, and each screen parsed `page` its own way. With 72k trips in the load test (`specs/load-test-72k/`) this was slow and inconsistent.

## Decision

- Counted lists (admin users, trips, events; organizer and joiner trips; joiner requests; organizer people dialog) use offset paging and return `PageMeta` (`page`, `size`, `total`, `pages`).
- The public feed stays keyset-based (`cursor`, `size`); the client keeps a cursor stack for "previous". It has no total.
- Sizes are 10, 15, 20 or 50, default 10; no response holds more than 50 rows.
- Every paged `ORDER BY` ends with a unique key (usually `id`), so pages never overlap or skip rows.
- `page` and `size` are parsed only in server-app with `parsePaging` / `pageMeta` (`server-app/src/shared/pagination.ts`); an out-of-range page is clamped to the last one.
- The UI uses `ListPagination` / `UrlPagination` (`server-admin/src/components/list-pagination.tsx`).
- State lives in the URL as `?page&size`, except the feed (client state) and the requests dialog (`pendingPage`, `membersPage` params, local state).
- Exempt: dashboard previews and top-N lists (`limit`, max 50) and chat (its own `before`/`after` cursors).

## Consequences

- A new list must reuse these helpers; no per-screen paging code.
- Offset paging costs a `COUNT` per request and drifts if rows change between pages; accepted for admin and personal lists. The feed avoids both through keyset.
- Response shapes changed (`total`, `pages` on every counted list), so during a deploy the two Vercel projects can briefly be out of step: the admin lists, the organizer members/requests dialog and the joiner My Trips/Requests pages can fail to render until both projects run the new version (a minute at most). Deploy server-app first when possible.
