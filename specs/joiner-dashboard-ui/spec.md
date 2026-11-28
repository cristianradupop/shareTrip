# Joiner dashboard UI fixes and request rows (slice 1 of 4)

Source: user request 2026-11-28 ("Upgrade the /joiner Traveler Workspace dashboard and build a Trip Chat & Messaging System"). Slice 1 of 4: (1) this spec; (2) trip chat (data, API, inbox for joiner + organizer); (3) welcome notification in the bell (no email); (4) destination-matched covers + hover elevation.

## Problem

The /joiner dashboard renders a literal `\r\n` between the stat cards, the header badges show a hardcoded "0" that overlaps the icons, and the sidebar repeats a "Browse trips" call to action. Recent request rows waste space, their "View Trip" link goes to a page that does not exist and "Withdraw" does nothing. New joiners get no guidance on what to do next.

## Behaviour

- Given the /joiner dashboard, when it renders, then no literal `\r\n` text appears and the three stat cards (Trips you're joining, Upcoming adventures, Requests awaiting a reply) sit in one row of 3 columns from the `sm` breakpoint up.
- Given the joiner header, when a badge count is 0, then no badge is drawn; when it is above 0, the badge sits on the icon's top-right corner without covering the neighbouring icon. (Real counts arrive in slices 2 and 3; until then the counts are 0.)
- Given the joiner sidebar, when it renders, then the "Browse trips" card is replaced by a Profile Strength card showing a percentage, a progress bar and a "Complete profile" link to /joiner/profile.
- Given a profile, when the percentage is computed, then it is the share of filled editable fields: first name, last name, photo, phone, address, gender (6 fields, rounded to a whole percent). At 100% the card says the profile is complete.
- Given the dashboard hero ("Ready for your next adventure, <name>?"), when it renders, then it has a subtle travel gradient/overlay and a 3-step quick guide (1 Complete your profile → 2 Request to join a crew → 3 Plan together in Trip Chat) with connector lines and each step's done state.
- Given the quick guide, when the user dismisses it, then it stays hidden in that browser (localStorage, read/write wrapped in try/catch); it also hides on its own when steps 1 and 2 are done and the user has at least one approved trip.
- Given a row in Recent requests (dashboard) and on /joiner/requests, when it renders, then it is compact: cover thumbnail left (TripCover fallback when there is no photo), destination, dates and organizer in the middle, status badge and actions on the right, always visible (not hover-only).
- Given a request row, when the user clicks "View trip", then /joiner/trips/[id] opens: a read-only page with cover, destination, dates, organizer and the user's own status. It returns 404 for a trip that does not exist.
- Given a pending request, when the user clicks "Cancel request" and confirms, then DELETE /api/trips/[id]/request is called and the list refreshes; approved and declined rows show no Cancel button.
- Given a request row, when it renders, then an "Ask organizer" button is shown disabled with a "coming soon" hint (enabled in slice 2).
- Given an approved trip in "Your next trips", when it renders, then the card shows a prominent "Open trip chat" button, disabled with a "coming soon" hint until slice 2.

## Out of scope

Chat tables, endpoints and inbox (slice 2); notifications and any email (slice 3, no email decided); cover image sourcing and hover elevation (slice 4); bio/travel-interest profile fields; leaving an approved trip.

## Constraints

- ADR 0005: server-admin has no DB; any new read goes through a server-app handler calling `requireApiUser` first. A joiner trip detail endpoint must only return trips the caller may see (an active/full public trip, or one they requested or joined).
- Learnings: mock `@/db/client` in tests; new SQL must run against real Postgres before gate 2; no Date objects in raw sql.
- ADR 0006: a new localStorage key must be listed on /privacy.
- Joiner zone files are owned by this developer (user confirmed 2026-11-28).

## Open questions

None.
