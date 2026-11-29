# Plan: Public trip detail page

Spec: [spec.md](spec.md) · Status: approved 2026-11-29

## Approach
Add a public `GET /api/trips/[id]` next to the existing PATCH. It validates the id first, then reads the optional session, then calls a new `getPublicTrip`, which reuses `feedColumns`, `viewerColumns` and `visibleConditions({})` (no organizer exclusion). It returns `{ trip: FeedTrip, isOwner }` and never sends `organizerId` or an email. The server-admin route `(main)/trips/[id]/page.tsx` loads it through a React `cache()` loader, shared by `generateMetadata` (with `title.absolute`) and the page. A 404 from the API calls `notFound()`. Feed cards get a stretched link that sits next to the Join slot, not around it. On a plain left-click, the feed saves a one-time snapshot to sessionStorage (city, size, cursor stack, since). FeedClient reads it once and deletes it on its next mount, which covers both the Back button and "Back to trips".

## Options considered
- Feed restore with a sessionStorage one-time snapshot: a short flash of page 1 before page N loads. Chosen: small change, the keyset cursor stack survives, ADR 0007 stays as written ("feed: client state").
- Feed restore with URL params (`?city&size&cursor`) plus the previous-cursor stack in the URL or history.state: SSR without a flash, but long URLs, the landing page would parse cursors, and "Back to trips" would need the URL. Rejected as larger.
- Rely on Next keeping component state on Back: no effect with Cache Components off (unverified), and it does nothing for the "Back to trips" link. Rejected.
- Owner flag as a response wrapper `{trip, isOwner}`: chosen. Alternatives: adding `organizerId` to FeedTrip (leaks to anonymous visitors) or a new `JoinState "owner"` (changes a shared union and the exhaustive switch in `joinActionView`). Both rejected.

## Risks and assumptions
- ADR 0005: access is decided in the handler, the session is only used for viewer state, and the fields are exactly FeedTrip's. Order matters: `z.guid()` check, then `getApiSession`, then the query. This keeps malformed ids away from the DB and makes the e2e test DB-free.
- ADR 0006: no cookie and no tracked field. The new sessionStorage key `tt_feed_return` is functional and gets a "Necessary" row on /privacy. Analytics already turns `/trips/<uuid>` into `/trips/:id`. No new `data-track`.
- ADR 0007: the feed query is unchanged. The restore only replays an existing cursor. No ADR change.
- The `FeedTripCard` `action` slot and the `JoinAction({trip,onPatched})` contract stay the same; only optional props are added. The joiner page's `FeedTripCard` (server component, no `href`) renders exactly as today.
- Card links use `prefetch={false}`, so 10 cards don't trigger 10 server renders.
- No `loading.tsx` under `trips/[id]`, so `notFound()` returns a real 404 status (not-found.md: the status stays 200 once streaming has started).
- Assumption: trip length counts both ends (departure to return + 1). With no return date it shows "Return date not set".
- Unverified: whether Next 16 keeps FeedClient mounted on Back. If it does, the snapshot stays unread, and the 30-minute TTL limits a stale restore.
- Learnings that apply:
  - Mock `@/db/client` in the new handler test (copy the setup of `feed.test.ts`).
  - Run the new SQL against real Postgres (local `tripshare`, UTC) before gate 2.
  - Wrap correlated subqueries in sql``. `getPublicTrip` reuses `joinedExpr` and `viewerColumns` as they are; add no new top-level correlated field.
  - `since` only from page 1: the restore brings back the original generation's `since`, and the `pageLoaded` rule is untouched.
  - Don't assert exact `state.updates` counts (no mutations here).
  - No `Date` in raw sql: `todayIso()` already passes a string.

## Tasks
- [x] T1 Public read API
  - files: `server-app/src/data/trips.ts`, `server-app/src/app/api/trips/[id]/route.ts`, `server-app/src/shared/types.ts`, `server-app/README.md`, new `server-app/src/test/api/trip-detail.test.ts`
  - Shared identifiers:
    - `getPublicTrip(id: string, viewer?: FeedViewer): Promise<{ trip: FeedTrip; organizerId: string } | null>`, using `feedColumns`, `viewerColumns(viewer)`, `organizerId: trips.organizerId`, `and(eq(trips.id,id), ...visibleConditions({}))`, `.limit(1)`.
    - `export type PublicTripResponse = { trip: FeedTrip; isOwner: boolean }`.
    - `GET`: 200 with `Cache-Control: private, no-store`, otherwise `jsonError("Trip not found", 404)`.
  - tests:
    - anonymous: 200, `isOwner:false`, called with `(id, undefined)`, body has no `organizerId` or `email`
    - session: viewer `{id, gender}` is passed
    - owner session: `isOwner:true`
    - malformed id: 404 and the data layer is never called
    - null result: 404
    - no-store header
    - authz.test still sees PATCH as protected
  - done when: the tests pass and the README endpoint table lists the GET.
- [x] T2 Login return target on the Join action
  - files: `server-admin/src/lib/join-action.ts`, `server-admin/src/components/trips/join-action.tsx`, `server-admin/src/lib/join-action.test.ts`
  - Shared identifiers: `joinActionView(trip, loginNext?: string)`; `JoinAction` gains an optional `loginNext?: string`.
  - Behaviour: with `loginNext`, the logged-out label is "Log in to join" and the href is `/login?next=${encodeURIComponent(loginNext)}`. Without it, everything is unchanged ("Join", `/#trips`).
  - tests: the existing cases are unchanged; new cases for `loginNext` on an open trip and on a full trip (still "Full", disabled).
- [x] T3 Detail helpers
  - files: new `server-admin/src/lib/trip-detail.ts` + `.test.ts`
  - Shared identifiers:
    - `tripLengthDays(departure: string, back: string | null): number | null` (UTC, inclusive)
    - `metaDescription(theme: string, max = 160): string` (collapses whitespace, ends with "…" when cut)
    - `tripPageTitle(city, country) => "City, Country · TripTogether"`
  - tests: same-day trip = 1, 10th to 12th = 3, null return = null, a month boundary, truncation and short text, the title format.
- [x] T4 The page
  - files: new `server-admin/src/app/(main)/trips/[id]/page.tsx`, new `server-admin/src/components/trips/trip-detail-join.tsx` (client), `e2e/smoke.spec.ts`
  - Page:
    - The loader uses `apiFetch` (not `apiGet`): 404 calls `notFound()`, any other non-OK status throws.
    - `generateMetadata` returns `{ title: { absolute: tripPageTitle(...) }, description: metaDescription(theme) }`.
    - Layout: a home-style hero (cover via `TripCover` + gradient + `MainNav`), then a `bg-card` rounded section with every field from the spec, `feedCardView` for seats and free spots, and the description in `whitespace-pre-line break-words`.
    - "Back to trips" links to `/#trips`.
    - Owner: a "Your trip" note plus a link to `/organizer/trips` instead of Join.
  - `TripDetailJoin({ trip })`:
    - holds the trip in `useState`
    - renders `JoinAction` with `loginNext={`/trips/${trip.id}`}`
    - `onPatched` merges the patch and calls `router.refresh()`
    - shows a "Member page" link to `/joiner/trips/<id>` when `viewerState === "joined"`
  - tests: e2e `/trips/not-a-uuid` and an unknown uuid both return 404 (no DB needed).
- [x] T5 Card link and feed restore
  - files: `server-admin/src/components/trips/feed-trip-card.tsx`, `server-admin/src/lib/feed-state.ts` (+ test), new `server-admin/src/lib/feed-restore.ts` (+ test), `server-admin/src/components/trips/feed-client.tsx`
  - Card:
    - Optional `href?: string; onOpen?: () => void`.
    - The article gets `relative`. A `<Link prefetch={false} className="absolute inset-0 z-10 rounded-[1.75rem] focus-visible:ring...">` with sr-only text `View trip to {city}, {country}`.
    - The action wrapper gets `relative z-20`, so Join stays clickable and is not nested in the link.
  - Shared identifiers:
    - `FEED_RESTORE_KEY = "tt_feed_return"`, `FEED_RESTORE_TTL_MS = 1_800_000`
    - `FeedSnapshot = Pick<FeedState,"city"|"size"|"pageCursor"|"prevCursors"|"since"> & { savedAt: number }`
    - `snapshotOf(state, now)`
    - `parseSnapshot(raw: string | null, now: number): FeedSnapshot | null` (bad JSON, a size outside `PAGE_SIZES`, non-string cursors and expired snapshots give null)
    - `isPlainClick(e)` (button 0, no meta/ctrl/shift/alt, not defaultPrevented)
    - reducer action `{ type: "restore"; snapshot }`: `firstPage` + those fields, `gen + 1`
  - FeedClient:
    - On a plain click, writes the snapshot (try/catch).
    - In a mount effect, reads it and removes the key. If the snapshot is not the default (page 1, no city, default size), it dispatches `restore`.
  - tests:
    - parse and validation cases
    - `isPlainClick` with each modifier key
    - `restore` sets the cursor stack and keeps `since`
    - a later page-1 `pageLoaded` moves `since` again, a page-N load does not
  - done when: Previous/Next work after a restore.
- [x] T6 Privacy and docs
  - files: `server-admin/src/app/(main)/privacy/page.tsx` (new row "tt_feed_return (sessionStorage)", Necessary, "Until you return to the feed or close the tab, at most 30 minutes"), `README.md` line about `FeedTripCard` (`href` prop)
  - done when: /privacy renders the row.

## Verification
- `pnpm check`; `pnpm build && pnpm e2e`.
- Live SQL check before gate 2: call `getPublicTrip` on the local `tripshare` DB through the `tsx --conditions=react-server --eval` recipe. Check an active trip, a cancelled one, a departed one, and one with a viewer.
- `pnpm dev`, logged out:
  - Open a card. Cmd+click opens a new tab. Clicking Join goes to login and does not open the trip.
  - On the page: all the fields, line breaks kept, the tab title.
  - "Log in to join" returns to `/trips/<id>` after login.
  - Feed page 2 with a city filter, open a trip, then press Back and use "Back to trips": both give the same page, size and city, and Previous works.
- Logged in as `alex`: his own trip shows "Your trip" and the edit link. As `andrei`: Requested/Withdraw. As a member: the member page link.
- 404 for a cancelled trip, a past trip, a malformed id and an unknown id.

## Open questions
- [nice] The logged-out label on the detail page: "Log in to join" (planned, literal reading of the spec) or "Join" like the card?
- [nice] The edit link goes to `/organizer/trips` (the list with the Edit dialog), because there is no edit route. The trip may not be on page 1 there. Is that acceptable?
- [nice] Trip length counts both ends (10 to 12 = 3 days), and a trip without a return date shows "Return date not set". Is that acceptable?

## Run notes
- IMPLEMENT T1: tester built the test session with an optional `session` field, so tsc failed on the test itself → tester fixed it by spreading userSession()
- IMPLEMENT T4: e2e test expected 404 for a well-formed unknown uuid, but e2e runs with a dummy DB so that path queries and 500s → kept only the malformed-id case in e2e; unknown/invisible trip stays covered by the handler unit test
- REVIEW: posting date missing from the page (spec field), joined count not explicit, FeedTripCard attached onClick whenever href was set (breaks server-component callers), no data-layer test for getPublicTrip → fix round 1 (Posted row, "n joined", onClick only with onOpen, snapshot cleared on login, trips.public.test.ts)
- VERIFY (after review): Withdraw/Leave kept the dark-card QUIET style (white on white/10) on the light trip page, nearly invisible → JoinAction got an optional surface="light" (default "dark" unchanged), used by TripDetailJoin
