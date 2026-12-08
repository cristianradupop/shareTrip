# Traveler profile: bio, travel styles and stats

Source: colleague feedback 2026-12-08 ("Profilul organizatorului", "Informații despre ceilalți participanți", "Observație generală": compatibility between travelers). PR 1 of 4 (next: participants on the trip page, accommodation, Google Translate fallback).

## Problem

Before joining a trip, a user can see only the organizer's name, photo, rating and reviews. Nothing says what kind of traveler they are, so compatibility, which the feedback calls as important as the destination, can't be judged. Every user gets an optional traveler profile: an "About me" text, travel styles from a fixed list and stats computed from their trips. It is shown on the public profile page `/organizers/[id]` and is the basis for the participants list in PR 2.

## Behaviour

- Given a logged-in user on /joiner/profile or /organizer/profile, when they enter "About me" (max 500 characters) and pick any number of travel styles and save, then both are stored in a new per-user table (not Better Auth's `user`) and shown again on reload.
- Given that save, then one `account.edited` audit event is recorded in the same transaction, with the changed field names only (`bio`, `travelStyles`), never the values.
- Given a PATCH with only `bio` and/or `travelStyles`, then it is accepted (the "at least one field" rule counts them); a bio over 500 characters or an unknown style key is refused with 400 and nothing is saved.
- Given an empty bio, then it is stored as null; given no styles picked, then the list is empty.
- The style keys are fixed and stable: adventurer, explorer, relaxation, spontaneous, planner, cultural, foodie, nature, nightlife, budget; their labels are translated in all 7 locales.
- Given anyone, logged in or not, on /organizers/[id], then the page shows one traveler-profile layout for every user: header (avatar, name, verified badge, rating), "About me", travel styles, and stats: trips organized, trips joined, member since (month and year from `user.createdAt`).
- Trips organized = trips the user organizes that have finished (return date, or departure date when there is no return date, before today) and are not cancelled.
- Trips joined = finished, not cancelled trips where the user is an approved member (`trip_members`); the organizer's own seat never counts.
- Given a user who has never organized a trip, then the same layout is shown, with a short "new organizer" line instead of the reviews section; a user who has organized sees the reviews section as today.
- Given a user with no bio and no styles, then the page shows a short "nothing here yet" line for each, not an empty box.
- The editor tells the user that bio and styles are visible on their public profile.

## Out of scope

- The participants list on the trip page (PR 2), accommodation fields (PR 3), translation fallback (PR 4).
- Compatibility scores, questionnaires, filtering the feed by style.
- A new URL: the page stays /organizers/[id], so existing links from `OrganizerRatingBadge` keep working.

## Constraints

- ADR 0005: DB and API in server-app, UI in server-admin; ADR 0009: own per-user table pattern (`identity_verifications`), FK to `user.id` on delete cascade; migration generated with `pnpm db:generate` (0011), additive only.
- ADR 0010: every new string in all 7 locale files (parity test); the shared profile components are translated.
- PATCH /api/profile keeps `checkSameOrigin`, `requireApiUser` first, JSON or multipart (multi-select via `form.getAll`); bio and styles never go into `tx.update(user)`.
- Learnings: stats with `IN (… UNION ALL …)` or separate counts, not OR across tables; correlated subqueries wrapped in `sql` with a SQL-capture test; run the new SQL against real local Postgres (read-only) before gate 2; `data-track` on every new control.
- The shared profile components also render on /organizer/profile (colleague's zone): flag it in the PR.

## Open questions

None.
