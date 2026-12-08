# My Trips includes the trips I organize

Source: tester feedback 2026-12-06, item 5 ("după ce am creat o excursie, aceasta nu a apărut în My Trips")

## Problem

`/joiner/trips` ("My Trips") lists only rows of `trip_members`, and an organizer is never a member of their own trip: their seat is counted as `joined + 1`. So a user who creates a trip does not see it in My Trips, and the tester expected it there. The approved decision: My Trips shows the trips the user organizes too, marked "Organizer", next to the ones they joined.

## Behaviour

- Given a user who organizes trip A and is a member of trip B, when they open My Trips (All), then both A and B are listed, soonest departure first.
- Given that list, then A's card carries an "Organizer" label and B's does not.
- Given a finished, not cancelled trip A organized by the user, when they open My Trips → Past, then A is listed, without "Leave a review" and without the "View" link (the joiner detail page has no data for an organizer).
- Given a user who organizes an upcoming trip, when they open the joiner dashboard, then the trip counts in "Trips" and "Upcoming" and appears under "Next trips".
- Given a user who neither organizes nor joined any trip, when they open My Trips, then the list is empty (no example trips).
- Given trip A organized by the user, when they click "Group chat" on its card, then the trip's conversation opens (the inbox already lists organized trips).
- Given another user's request, when the API is called, then only the caller's own trips (organized or joined) are returned; the organizer id always comes from the session.

## Out of scope

- The organizer zone pages (`/organizer/trips`), which keep their own list.
- The joiner trip detail page `/joiner/trips/[id]` for organized trips.
- Join requests ("My Requests"), which stay requests only.

## Constraints

- `server-app/src/shared` stays DB-free; `JoinerTrip.role` is added as an optional field (shared file: flag to the colleague in the PR).
- Learnings: wrap correlated subqueries in select fields and give them a SQL-capture test; run the new SQL once against real Postgres before gate 2 (read-only).
- ADR 0007 paging (`parsePaging`/`pageMeta`) unchanged; ADR 0010: new UI string in all 7 locales; every new link/button has a `data-track`.

## Open questions

None.
