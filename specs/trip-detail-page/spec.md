# Public trip detail page

Source: human request, 2026-11-29 (chat)

## Problem

Trip cards on the home feed are not clickable, and the description (`trips.theme`, up to 1000 characters) is clamped to two lines, so visitors can't read a trip in full. The human wants every card to open its own page, in the same colour theme as the home page, with all of the trip's details laid out clearly, for anyone, logged in or not.

## Behaviour

- Given a trip card in the home feed, when the user clicks anywhere on it (outside the Join action), then `/trips/<id>` opens in the same tab; Ctrl/Cmd+click opens it in a new tab; clicking Join still only does the join action.
- Given an active or full trip that has not departed, when anyone (logged out or logged in) opens `/trips/<id>`, then the page shows: cover photo, city and country, departure and return dates, trip length in days, budget and currency, transport, gender, max travelers, joined count and exact free seats, the organizer's "First L." name and photo, the posting date, and the full description with its line breaks kept.
- Given a cancelled trip, a departed trip, a malformed id or an unknown id, when anyone opens `/trips/<id>`, then they get a 404 page (public data no wider than the feed's).
- Given a logged-out visitor on the page, then the Join action shows "log in to join", which goes to login and returns to `/trips/<id>` afterwards.
- Given a logged-in user who is not the organizer, then the page shows the same Join action as the card (Join / Requested / Member / Full), with the same rules; an approved member also sees a link to the member page `/joiner/trips/<id>` (with the chat).
- Given the logged-in organizer opening their own trip, then the page shows normally with a "Your trip" note and a link to edit it instead of Join.
- Given the page, then it has a "Back to trips" link to the home feed, and the browser tab title is "<City>, <Country> · TripTogether" with a meta description taken from the trip description.
- Given the feed on page N with a city filter, when the user opens a trip and comes back (Back button or "Back to trips"), then the feed shows the same page, size and city filter as before.
- The public API returns the same fields as a feed trip (no email, no member list); the organizer's own trip is readable by id even though the feed hides it.

## Out of scope

- Open Graph image preview; showing approved members publicly; cancelled/departed trip pages; editing from this page (only a link to the existing edit flow).

## Constraints

- ADR 0005: server-app decides access in the handler; the new public GET works without a session and uses the session only for the viewer state; no emails or personal data beyond the feed's.
- specs/public-feed-home: visitors see only active/full trips that have not departed; organizer "First L." name and photo only. specs/feed-join: JoinAction / FeedTripCard `action` slot contract stays stable (shared-file rule).
- ADR 0006: no new cookie or tracked field (analytics already normalizes UUID paths to `:id`); if feed state is stored in the browser to restore it, it must not be tracking and /privacy must be checked.
- ADR 0007 / learnings: the feed stays keyset with `trips_feed_idx`; `since` only from a page-1 response; mock `@/db/client` in tests; run new SQL against real Postgres before gate 2; wrap correlated subqueries in sql``.
- Valid HTML: no Join button nested inside a link (stretched link). UI text in English like the rest of the app.
- `server-app/src/shared` is a shared file: keep the change small.

## Open questions

- None.
