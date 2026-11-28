# Plan: Joiner dashboard UI fixes and request rows (slice 1 of 4)

Spec: [spec.md](spec.md) · Status: approved 2026-11-28

## Approach
This is a UI-only slice and touches no server-app code or SQL. All pure logic goes in a new `server-admin/src/lib/joiner.ts`, tested in `joiner.test.ts`. The components change as follows:
- The dashboard, shell, request rows and trip card are reworked in place.
- Cancel is a small client child that calls the existing `DELETE /api/trips/[id]/request`.
- The new read-only page `/joiner/trips/[id]` is a Server Component. It reads the existing `GET /api/joiner/trips` and looks the trip up among the caller's own requests and memberships with a pure `findJoinerTrip`. If the trip is not there, it calls `notFound()`.

## Options considered
- A) New `GET /api/joiner/trips/[id]` plus a data function covering public, requested or joined trips. It adds new SQL, which per the learnings must be run on live Postgres before gate 2 (no local DB), plus handler tests. Rejected because the page is only reached from the user's own rows.
- B) The page reuses `/api/joiner/trips` and filters by id (chosen). No new SQL or endpoint, ADR 0005 is respected and only the caller's own trips are visible. The page 404s for public trips the user never requested; the spec allows that but does not require more.
- Quick-guide hydration: render nothing until mounted, then read localStorage in `useEffect`. This is the `consent-provider.tsx` pattern, with the same eslint-disable comment. New users see the guide appear just after hydration, and a dismissed guide never flashes.

## Risks and assumptions
- ADR 0005: no DB access in server-admin, and the only read is via `apiGet`, which forwards the cookie; `requireApiUser` already guards `/api/joiner/trips`. ADR 0006: the new localStorage key `tt_joiner_guide_dismissed` is added to `cookies[]` in `/privacy` (category Necessary, kept until browser data is cleared). No ADR conflict.
- Learnings:
  - "mock `@/db/client`" does not apply, because the server-admin lib tests are pure.
  - "Run new SQL on real Postgres" and "no Date in raw sql" are respected by writing no SQL at all.
  - The handler-test rules do not apply, because no handler changes.
- Assumption: step 2 ("Request to join a crew") is done when there is at least one request of any status or one membership. Step 3 (Trip Chat) is never marked done in slice 1, because chat does not exist yet.
- Assumption: `hasApprovedTrip` = `trips.length > 0` or any request with status `approved`.
- Assumption: badges are capped at "9+" so they fit `size-5`.
- Assumption: a `JoinerTrip` without a request row is shown on the detail page with status `approved`. `getJoinerTrips` returns no `photoUrl`, so `TripCover` falls back to a bundled photo.
- Assumption: on the detail page, `tripStatus` comes from the memberships list and is `null` when the trip is only in the requests list.
- Coupling:
  - `JoinerShell` props change, so `(joiner)/joiner/layout.tsx` must pass them.
  - `JoinerRequestCard` is used by the dashboard and `/joiner/requests`.
  - The 4-field completion calculation in `page.tsx` goes away.
  - No types change in `server-app/src/shared`.
- Joiner files have a UTF-8 BOM and CRLF line endings. Keep both, and replace the literal `\r\n` on `page.tsx:39` with a real line break.
- Do not touch the untracked `server-app/src/data/trips.ts.fixed`; it is a broken leftover.

Shared identifiers, all exported from `server-admin/src/lib/joiner.ts`:
- `PROFILE_FIELDS_TOTAL = 6`
- `profileStrength(u: Pick<SessionUser,"firstName"|"lastName"|"image"|"phone"|"address"|"gender">): { percent: number; filled: number; total: 6; complete: boolean }`. A string counts as filled when its trim is non-empty; gender and image count when non-null and non-empty; the percent is `Math.round`.
- `QUICK_GUIDE_STORAGE_KEY = "tt_joiner_guide_dismissed"`, with stored value `"1"`.
- `quickGuideState({ profileComplete, hasRequested, hasApprovedTrip, dismissed }): { steps: { id: "profile"|"request"|"chat"; done: boolean }[]; visible: boolean }`, where `visible = !dismissed && !(profileComplete && hasRequested && hasApprovedTrip)`.
- `badgeLabel(count: number): string | null`, giving `null` for `<= 0` or non-finite, `"9+"` for more than 9, otherwise `String(count)`.
- `canCancelRequest(status: JoinerRequest["status"]): boolean`, true only for `pending`.
- `type JoinerTripDetail = { id; destinationCity; destinationCountry; departureDate; returnDate: string|null; organizerName; organizerImage: string|null; photoUrl: string|null; tripStatus: JoinerTrip["status"]|null; myStatus: JoinerRequest["status"] }`
- `findJoinerTrip(data: Pick<JoinerTripsResponse,"trips"|"requests">, id: string): JoinerTripDetail | null`

Component props:
- `JoinerShell` gets new props `profile: { percent: number; complete: boolean }` and `counts?: { messages: number; notifications: number }` (default 0/0).
- New `CancelRequestButton({ tripId, destination }: { tripId: string; destination: string })`.

## Tasks
- [x] T1 Pure logic · files: `server-admin/src/lib/joiner.ts`, `server-admin/src/lib/joiner.test.ts` · tests (`pnpm test:file server-admin/src/lib/joiner.test.ts`):
  - `profileStrength`: 0/6 gives 0, 1/6 gives 17, 3/6 gives 50, 6/6 gives 100 and complete, whitespace-only counts as empty, a null gender or image is empty.
  - `quickGuideState`: dismissed hides it; all three conditions hide it; otherwise it is visible; the step done flags are right and chat is always false.
  - `badgeLabel`: 0, -1 and NaN give null; 3 gives "3"; 12 gives "9+".
  - `canCancelRequest`: true only for pending.
  - `findJoinerTrip`: found via a request (with its status), found via membership only (approved), membership adds `tripStatus`, unknown id gives null.
  - · done when: the tests pass.
- [x] T2 Shell: badges, Profile Strength card · files: `server-admin/src/components/joiner/joiner-nav.tsx`, `server-admin/src/components/joiner/profile-strength-card.tsx` (new), `server-admin/src/app/(joiner)/joiner/layout.tsx` · tests: T1 `badgeLabel` and `profileStrength` · done when:
  - The badge is drawn only when `badgeLabel` returns non-null, at `-right-0.5 -top-0.5` with a ring, and does not cover the neighbouring icon.
  - The "Browse trips" card (lines 84-91) is replaced by `ProfileStrengthCard`: percent, a `role="progressbar"` bar, and a "Complete profile" link to `/joiner/profile`, or "Your profile is complete" at 100%.
  - The card is also shown in the mobile menu.
  - The layout passes `profile` from `profileStrength(user)`.
- [x] T3 Dashboard hero, stats, quick guide · files: `server-admin/src/app/(joiner)/joiner/page.tsx`, `server-admin/src/components/joiner/quick-guide.tsx` (new, client) · tests: T1 `quickGuideState` · done when:
  - No `\r\n` text appears, and the three stat cards sit in `sm:grid-cols-3`.
  - The hero has a gradient overlay.
  - The guide shows 3 steps with connector lines and done states. Dismissing writes the key inside try/catch and hides the guide; the read is also in try/catch.
  - The old 4-field banner is removed (see Open questions).
- [x] T4 Compact request row and Cancel · files: `server-admin/src/components/joiner/joiner-request-card.tsx`, `server-admin/src/components/joiner/cancel-request-button.tsx` (new, client: `AlertDialog`, `clientFetch(..., { method: "DELETE" })`, `toast` from `sonner`, `router.refresh()`) · tests: T1 `canCancelRequest` · done when:
  - The row shows a `TripCover` thumbnail on the left; destination, dates and organizer in the middle; status and actions on the right.
  - The actions are always visible: "View trip" links to `/joiner/trips/[id]`, and "Ask organizer" is disabled with a visible "Coming soon".
  - Cancel appears only for pending requests and refreshes the list.
- [x] T5 Trip detail page · files: `server-admin/src/app/(joiner)/joiner/trips/[id]/page.tsx` (new; `PageProps<"/joiner/trips/[id]">`, `await params`, `notFound()` from `next/navigation`) · tests: T1 `findJoinerTrip` · done when: the page shows cover, destination, dates, organizer and "Your status"; an unknown or malformed id gives a 404 page.
- [x] T6 Trip card chat CTA and privacy · files: `server-admin/src/components/joiner/joiner-trip-card.tsx`, `server-admin/src/app/(main)/privacy/page.tsx` · done when: the "Open trip chat" button is prominent, disabled and marked "Coming soon" (not shown on cancelled trips), and `/privacy` lists `tt_joiner_guide_dismissed (localStorage)`.

## Verification
- Run `pnpm check`, then `pnpm build && pnpm e2e`.
- Verifier pass in `pnpm dev` (Playwright MCP), logged in as `alex`, at desktop width and at 375px:
  - `/joiner`: no `\r\n`; three cards in one row; no "0" badges; the Profile Strength card is in the sidebar and the mobile menu.
  - Quick guide: dismiss it, reload, and it stays hidden. Clear the key afterwards.
  - `/joiner/requests`: rows are compact and the actions are visible without hover.
  - "View trip" opens `/joiner/trips/<id>`; `/joiner/trips/00000000-0000-0000-0000-000000000000` gives a 404.
  - Cancel works on a pending request; approved and declined rows have no Cancel button.
  - "Open trip chat" is disabled.
- The Cancel check writes to the live DB. Record which trip it was, then restore the request by requesting to join again from the landing feed. `audit_events` will keep a `trip.withdrawn` and a new request event; that is append-only and expected.

## Open questions
- Resolved 2026-11-28: remove the 4-field banner (human approved).

## Run notes
- VERIFY: Playwright MCP could not start (it wants Chrome at the default path; not installed) and `pnpm dev` cannot log in (server-app/.env.local points at a local Postgres that is not running) → ran a Playwright script with the bundled Chromium against `next start` of server-admin with `SERVER_APP_URL=https://share-trip-inky.vercel.app` and an injected live session cookie (read-only). Demo user `alex` has no requests; `andrei` has one (declined).
- REVIEW: warning, quick-guide step 3 copy differed from the spec → changed to "Plan together in Trip Chat".
