# Participants on the trip page

Source: colleague feedback 2026-12-08 ("Informații despre ceilalți participanți"). PR 2 of 4, after specs/traveler-profile (PR 1, shipped as #103).

## Problem

Before joining, a user sees only "Organizer + N joined" on /trips/[id]: nothing about who the other travelers are. The feedback asks to see their profiles and travel styles, because not fitting the group can spoil the trip. Logged-in users now get the list of approved participants with their travel styles and a link to their traveler profile.

## Behaviour

- Given a logged-in user on /trips/[id], when the trip has approved members (`trip_members`), then a "Participants" section lists each one with avatar, first name + last-name initial ("Ana P."), the verified badge when their identity is verified, their travel styles (from `traveler_profiles`, translated labels) and a link to /organizers/[id].
- The list is ordered by join time (earliest first, then user id); the organizer is not in it (they keep their own "Organized by" block).
- A member with no traveler profile shows no styles (no empty box, no error).
- Given a logged-in user on a trip nobody has joined, then the "Participants" heading shows with a short "No one has joined yet" line.
- Given an anonymous visitor, then GET /api/trips/[id] returns no participant data at all (not hidden in the UI: absent from the response) and the page looks as today.
- The participants in the response never contain email, phone, address, birth date or gender; the response gets no new top-level `organizerId` (the trip already carries `trip.organizerId` for the rating link).
- The count line "Organizer + N joined" is unchanged.

## Out of scope

- The organizer in the list, ratings per participant, a hint for anonymous visitors, compatibility scores.
- The organizer zone's own members list (`listTripPeople`, organizer-only).

## Constraints

- ADR 0005: the session check lives in the handler (`getApiSession`, optional); the page only renders what it gets.
- ADR 0010: new strings in all 7 locale files; style labels reuse `enums.travelStyle`.
- ADR 0009: verified badge via `verifiedExpr` (expiry checked on read).
- Learnings: qualified correlated subqueries with a SQL-capture test; run the new SQL on local Postgres (read-only) before gate 2; `data-track` on every new link; tests mock `@/db/client`.
- `trip_members` and `FeedTripCard`'s action slot stay stable (CLAUDE.md shared-file rules).

## Open questions

None.
