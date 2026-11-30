# Plan: Admin list sort (A-Z / Z-A arrows)

Spec: [spec.md](spec.md) · Status: approved 2026-11-30

## Approach
The UI adds `sort=asc|desc` to the URL and server-app does all the sorting. A DB-free `parseSort` in `server-app/src/shared/sort.ts` treats any unknown value as "no sort". Each of the three admin handlers passes that value to its data function. When `sort` is set, the data function swaps its `ORDER BY` for a lowercased text key with `NULLS LAST`, then `created_at desc, id desc`. One client component, `SortArrows`, is used by all five pages. It calls a pure `sortHref` helper, which toggles or switches the sort and drops `page`, then navigates with `router.push`, the same way `UrlPagination` does.

## Options considered
- Sort key: two keys, `lower(first)` then `lower(last)` (chosen, it matches the spec's "first name, then last name"), against one `concat_ws` key. The concat key orders "Ana Maria B" before "Ana Z", which does not match "first then last".
- Direction SQL: one helper that writes `sql\`asc\``/`sql\`desc\`` plus `nulls last` (chosen). Drizzle `asc()`/`desc()` can't add `nulls last`, and Postgres's default `DESC NULLS FIRST` would put empty keys first. `sql.raw(dir)` would also work, but the helper needs no raw input at all.
- Event tie-break: `subject_label`, then `subject_id asc`, then `created_at desc, id desc` (chosen), so two subjects with the same label don't interleave. The alternative was label then time only.

## Risks and assumptions
- ADR 0007 is respected: paging is unchanged, every sorted `ORDER BY` ends with `id`, and the state stays in the URL. ADR 0005 is respected: the logic is in server-app and the UI only sets the URL. Response shapes don't change. A server-app that doesn't know `sort` simply ignores it, so the two Vercel projects can deploy in either order. No migration.
- Event sort key = the stored `audit_events.subject_label` (notNull). This is exactly what `EventTable` shows in the Account / Trip column (`e.subject.label`), even when the account or trip was renamed later.
- `firstName`, `lastName`, `destinationCity` and `destinationCountry` are all notNull. "Empty" therefore means `''` or blanks: `nullif(lower(trim(x)), '')` with `nulls last` covers it. Write the `''` literally in the template, not as `${""}`.
- Performance: there is no index for `nullif(lower(trim(...)))`. On 72k trips the sorted query does a full sort, which is acceptable for an admin page. Not measured.
- The existing unwired `listUsers` option `sort?: "newest" | "name"` is replaced by `sort?: SortDir`. `pagination.test.ts` lines 56, 63 and 68 use the old values and must be updated.
- Learnings that apply:
  - **Mock `@/db/client`.** The new data tests reuse the existing fakes in `pagination.test.ts`, `admin.test.ts` and `audit.test.ts`.
  - **Run new SQL on real Postgres before gate 2.** T6 runs all three functions through the tsx `--eval` recipe (orchestrator note: this Mac has no local `tripshare` DB, the setup script is Windows-only, so T6 runs read-only SELECTs against the DB in `server-app/.env.local`).
  - **No JS `Date` in raw `sql`.** The fragments contain only columns.
  - **Wrap correlated subqueries.** Doesn't apply: the order keys are plain columns, and drizzle stripping `"user".` from a single-table select is harmless here.
  - **`coalesce` param reused in select and groupBy.** Doesn't apply: no bound params in the order fragment and no GROUP BY.
  - **Braced `beforeEach` body when resetting a mock.** Applies to any new test.

## Shared identifiers (testers and coders must use these exact names)
- `server-app/src/shared/sort.ts`:
  - `export const SORT_DIRS = ["asc", "desc"] as const`
  - `export type SortDir = (typeof SORT_DIRS)[number]`
  - `export function parseSort(v: string | null | undefined): SortDir | undefined` (exact match only, so `"ASC"`, `""`, `null` and `"name"` all give `undefined`)
  - Re-exported from `server-app/src/shared/index.ts`.
- `server-app/src/data/sort-order.ts`: `export function textKeyOrder(col: AnyColumn | SQL, dir: SortDir): SQL`, which renders `nullif(lower(trim(<col>)), '') asc|desc nulls last`.
- Data signatures:
  - `listUsers({ q?, page, size, sort?: SortDir })`
  - `listAllTrips({ q?, status?, page, size, sort?: SortDir })`
  - `listEvents(view, paging: Paging & { sort?: SortDir })`
- Sorted orders (with no `sort`, the order stays as it is today):
  - Users: `textKeyOrder(user.firstName, d)`, `textKeyOrder(user.lastName, d)`, `desc(user.createdAt)`, `desc(user.id)`
  - Trips: `textKeyOrder(trips.destinationCity, d)`, `textKeyOrder(trips.destinationCountry, d)`, `desc(trips.createdAt)`, `desc(trips.id)`
  - Events: `textKeyOrder(auditEvents.subjectLabel, d)`, `asc(auditEvents.subjectId)`, `desc(auditEvents.createdAt)`, `desc(auditEvents.id)`
- Handlers pass `sort: parseSort(sp.get("sort"))`. Events call `listEvents(view, { ...parsePaging(..), sort })`.
- `server-admin/src/lib/sort.ts`: `export function sortHref(pathname: string, search: string, clicked: SortDir): string`. If the clicked direction is already active it deletes `sort`, otherwise it sets it. It always deletes `page` and keeps every other param. It returns `pathname` alone when no params are left.
- `server-admin/src/components/admin/sort-arrows.tsx`: `export function SortArrows()` (client component).
  - Lucide `ArrowDownAZ` and `ArrowDownZA` (both exist in the installed lucide-react).
  - `aria-label` "Sort A to Z" / "Sort Z to A", `aria-pressed`, `title`.
  - Button `size="icon-sm"`, `variant` `"secondary"` when active, `"ghost"` otherwise.
  - Navigates with `router.push(href, { scroll: false })`.

## Tasks
- [x] T1 Shared parser · files: `server-app/src/shared/sort.ts`, `server-app/src/shared/index.ts` · tests: `server-app/src/shared/sort.test.ts` (asc/desc pass; ASC, "", null, undefined, "name" give undefined) · done when: `parseSort` can be imported from `server-app/shared`.
- [x] T2 Order helper and users · files: `server-app/src/data/sort-order.ts`, `server-app/src/data/users.ts` · tests:
  - `server-app/src/data/sort-order.test.ts`: renders `lower(trim(`, `asc nulls last` / `desc nulls last`, and no params.
  - `pagination.test.ts`: no sort gives `created_at desc, id desc`; asc/desc give the `first_name` key, then `last_name`, then `id desc` last.
  - done when: those tests are green.
- [x] T3 Trips and events data · files: `server-app/src/data/admin.ts`, `server-app/src/data/audit.ts` · tests:
  - `admin.test.ts`: sort asc/desc puts `destination_city`, then `destination_country`, with `"id" desc` last; unsorted is unchanged.
  - `audit.test.ts`: sort puts `subject_label`, then `subject_id`, then `created_at desc`, then `id desc`; the existing unsorted "toHaveLength(2)" test stays.
  - done when: those tests are green.
- [x] T4 Handlers and docs · files: `server-app/src/app/api/admin/{users,trips,events}/route.ts`, `server-app/README.md` (rows 84, 87, 88 add `sort` = `asc`/`desc`) · tests:
  - `admin-read.test.ts`: `sort=desc` reaches `listAllTrips`/`listEvents`; `sort=bogus` gives `sort: undefined` and a 200.
  - `users-list.test.ts`: `sort=asc` is accepted with a 200, and `sort=x` with a 200.
  - done when: those tests are green.
- [x] T5 UI · files:
  - `server-admin/src/lib/sort.ts` and `sort-arrows.tsx` (new)
  - `users-table.tsx` and `trips-table.tsx`: arrows in the toolbar, before the count
  - the five pages (`admin/page.tsx`, `admin/trips/page.tsx`, `admin/{audit-log,activity,account-history}/page.tsx`): forward `sp.sort` when it is a string; the event pages add a toolbar div with `<SortArrows />` above `#events-list`
  - tests: `server-admin/src/lib/sort.test.ts` covers set asc, same arrow clears, other arrow switches, `page` dropped, `q`/`status`/`size` kept, and the bare path when empty
  - done when: `pnpm check` is green.
- [x] T6 Live SQL check · files: none · From `server-app/`, run `pnpm exec tsx --conditions=react-server --env-file=.env.local --eval '(async()=>{...})()'` (read-only SELECTs). Call `listUsers`, `listAllTrips` and `listEvents("audit", ...)` with sort asc, desc and none (watch for `.default` on the import). · done when: no Postgres error, the order is visibly A to Z and Z to A, and blank keys come last.

## Verification
- `pnpm check`, then `pnpm build && pnpm e2e` (no new e2e: these paths need the DB).
- The T6 tsx run (read-only).
- In-app check needs an admin session; agents can't read the admin password, so the human checks the five lists after deploy: arrows next to search/filter, none highlighted at first; A-Z sets `?sort=asc`, highlights, page 1; same arrow again removes `sort`; Z-A switches; `q`/`status`/`size` kept; survives refresh and back; analytics unchanged.

## Open questions
None.

## Run notes
