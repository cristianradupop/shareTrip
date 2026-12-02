# Organizer dashboard redesign

Source: human brief + screenshot of /organizer, 2026-12-02; approved at gate 1 with the recommended options.

## Problem

The three stat tiles are oversized solid blocks (one stark black), the page is empty below one or two trips, and the organizer cannot see pending requests, the next departure or their rating at a glance.

## Behaviour

- Header: "Welcome back, {firstName}! 👋" and a subtitle: next upcoming trip → "Your next trip starts in N days" (today / tomorrow variants), none → "No trips planned yet"; Create New Trip button stays (`?new=1` still opens it).
- KPI strip `grid-cols-1 sm:grid-cols-2 lg:grid-cols-4`, card style (bg-card, ring/border, soft tinted icon badge, value + label + sub-label), no solid black tile:
  1. Active trips = trips with status active/full that have not departed; sub-label "N open for joiners" (status active, seats left).
  2. Total travelers = joined members on those active trips; sub-label "X / Y seats filled" (Y = sum of max travelers of those trips).
  3. Pending requests = `stats.pendingRequests`; amber highlight when > 0; the card is a link to `#requests` (the panel below; `/organizer/requests` does not exist).
  4. Organizer rating: `<OrganizerRatingBadge size="md">` from `/api/organizers/{id}?size=1` ("New organizer" when 0 reviews); a failed read shows the badge with no reviews.
- Main area `lg:grid-cols-12`: trips column `lg:col-span-8`, side panel `lg:col-span-4`; stacked on mobile; no horizontal overflow at 360px.
- Trip cards (`OrganizerTripCard`, also used on /organizer/trips): taller cover; status pill top-right on the cover: Active, Full, Cancelled or Completed (departed); countdown badge for upcoming trips ("Starts today", "Starts tomorrow", "Starts in N days"); seat progress bar "N of M seats taken"; budget (formatted with the locale) • transport with icons; actions Edit (when `canEditTrip`), Requests (existing dialog, with a pending-count pill when > 0), Group chat (link `/organizer/messages?c={tripId}`). Dashboard shows up to 6 trips + a dashed "+ Create another trip" card that opens the create dialog; "View all →" stays.
- Pending requests panel (`id="requests"`): latest 3 pending requests across the organizer's own open trips (not cancelled, not departed), newest first: avatar, name, verified badge, trip city, Approve / Decline buttons (existing `PATCH /api/organizer/trips/{id}/requests/{userId}`, then `router.refresh()`; toasts translated). Empty: "No pending requests right now — share your trip link to attract travelers!" + "Copy invite link" (absolute URL of `/trips/{nextTripId}`, "Copied!" for 2 s) when an upcoming trip exists.
- Next departure card: nearest upcoming non-cancelled trip (city, country, date range, countdown) with "Open group chat" and "Edit trip" (when editable; otherwise "View trip" → `/trips/{id}`). Hidden when there is none.
- New API `GET /api/organizer/requests?limit=` (user; `limit` 1–10, default 3, 400 otherwise): `{ requests: OrganizerPendingRequest[] }` with `{ tripId, tripCity, tripCountry, userId, name, image, verified, requestedAt }` — only the session user's trips, never another organizer's; `Cache-Control: private, no-store`. Names follow the existing requests dialog (Person name).
- `OrganizerStats` gains `activeTrips`, `openTrips`, `seatsTaken`, `seatsTotal` (additive; the existing fields keep their meaning).
- Every new button/link has a `data-track` (org-kpi-pending, org-trip-chat, org-trip-requests, org-create-another, org-req-approve, org-req-decline, org-copy-invite, org-next-chat, org-next-edit, org-next-view). All new UI text in the 7 message files under `organizer.dashboard.*` / `organizer.tripCard.*`; the dashboard page and the trip card are fully translated (the requests dialog and other organizer pages stay English).

## Out of scope

Itineraries, a /organizer/requests page, trend charts, translating other organizer pages, schema changes.

## Constraints

- No migration. `requireApiUser` first; ownership from the session (`trips.organizer_id = session user`); no N+1 (one query for the 3 requests with joins; verified via `verifiedExpr`).
- `server-app/src/shared` DB-free; types there. Dates as ISO strings in raw SQL (learnings). Countdown computed from `YYYY-MM-DD` strings in UTC, not local Date parsing.
- Learnings: data-track, keys-not-text in client state, ICU `#` rule, 360px, translated toasts at render.
