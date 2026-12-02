# Organizer ratings

Source: human brief, 2026-12-01 (adapted from a Supabase/RLS brief to this project's Drizzle + route-handler architecture)

## Problem

Joiners decide whether to request a trip without any signal about how past trips with that organizer went. We add 1-5 star ratings with an optional comment from joiners who took part, an aggregate badge wherever a user deals with an organizer, and a public organizer page with the score and the reviews.

## Behaviour

- Given an approved member (`trip_members`) of a trip whose return date has passed and which is not cancelled, when they submit 1-5 stars and an optional comment (plain text, max 500 chars), then one rating is stored for (trip, reviewer), audited as an account/trip change, and the organizer's aggregate updates.
- Given a second submission for the same (trip, reviewer), then it is refused (409); ratings are final, there is no edit or delete by the author.
- Given a non-member, the organizer themself, a trip that has not returned yet, or a cancelled trip, then the submission is refused (403/409) before anything is written. No time limit after the return date.
- Given any feed page (`/`), then every trip card shows the organizer badge next to the name and Verified badge: `★ 4.8 (12)` (average rounded to 1 decimal, count), or "New organizer" when count is 0; the aggregate comes in the same query as the page (no per-card request, no N+1).
- Given `/trips/[id]`, the joiner trip card, `/joiner/trips/[id]` and the joiner request card, then the same badge appears next to the organizer name. The admin trips table is unchanged.
- Given any badge, then it links to the public page `/organizers/[id]`, which anonymous visitors can open: overall score, review count, and the reviews newest first, paged 10 per page (ADR 0007), each with reviewer "First L.", date, trip destination, stars and comment (star-only reviews listed without text). An unknown id gives 404.
- Given `/organizers/[id]` of a user who has never organized a trip, then instead of an empty list the page shows a welcoming hero: a background slideshow of 4 of the app's own travel photos (`public/photos`: balloons, roadtrip, tent, alps-clouds) cross-fading with a slow zoom (CSS only; a single still photo under `prefers-reduced-motion`), a dark gradient for legibility, the user's name and "New organizer", and an encouraging message. A visitor sees "Every great journey starts with a first step. <First>'s first trip is just around the corner." with an "Explore open trips" link to `/`; the user on their own page sees "Your first adventure is waiting." with an "Organize your first trip" link to `/organizer`.
- Given `/joiner/trips`, then a "Past trips" filter lists finished trips, and `/joiner/trips/[id]` of a finished, non-cancelled trip shows "Rate organizer" until the joiner has rated, then their rating.
- Given `/organizer/profile`, then the organizer sees their own badge and a "View my reviews" link to their public page.
- Given an admin, when they delete a review from the admin zone, then it is removed, audited, and the aggregate updates.
- Given a reviewer account is deleted, then their reviews go with it (FK cascade); a banned reviewer's reviews stay.
- `OrganizerRatingBadge { averageRating: number | null, count: number, size: "sm" | "md" }`: `averageRating` is null exactly when count is 0.

## Out of scope

Editing or deleting by the author; organizer replies; notifications; reporting a review; a rating deadline; minimum review threshold; badge in the admin trips table; Supabase RLS (the server bypasses it, authorization lives in the handlers).

## Constraints

- Migration only via `pnpm db:generate`, additive and backward compatible (ADR 0003); `migrate.yml` applies it to live on merge, only with the human's OK.
- Every mutating handler: `checkSameOrigin`, `requireApiUser`/`requireApiAdmin` first, `requireJson`; ownership and eligibility checked in the handler. Audit in the same transaction (`audit.ts`, new actions in `shared/audit.ts`).
- `server-app/src/shared` stays DB-free (ADR 0005). New lists page with `parsePaging`/`pageMeta` and `UrlPagination` (ADR 0007).
- Learnings: wrap correlated subqueries in an outer sql``; no JS Date in raw sql; verify new SQL on real local Postgres (`tripshare`); mock `@/db/client` in tests.
- The (joiner) zone belongs to the other developer: keep the edits there small and mention them in the PR.
- Public pages show reviewer "First L." only; no new cookie or tracked field, so `/privacy` needs no change.

## Open questions

None.

## Change (human, 2026-12-02): rate once the trip has started

A joiner can rate as soon as the trip has departed (departure date before today, the moment the card shows "Completed"), no longer only after the return date. "Past trips" lists started trips. `isTripFinished` (server-app `lib/rating-rules.ts` and server-admin `lib/rating.ts`) carries the rule; the API refuses earlier ratings with 409 "You can rate the organizer once the trip has started".
