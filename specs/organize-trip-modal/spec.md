# Organize a trip opens the create form over Home

Source: user request in chat, 2026-12-02 ("cand apas de pe home pe organise a trip, sa nu se mai deschida direct dashboard, ci meniul din dashboard Create new trip +, sa se deschida acea pagina peste home, daca nu sunt logat, sa ma duca la pagina de logare")

## Problem

The hero button "Organize a trip" on Home links to `/organizer`, so it drops the user on the organizer dashboard, and they must find "Create New Trip" there. The user wants the button to open the same create-trip form as a modal on top of Home. Someone who is not logged in must go to the login page first and come back to the open form.

## Behaviour

- Given a logged-in user on Home, when they click "Organize a trip", then the create-trip form (the dashboard's "Create New Trip" dialog) opens over Home and the URL becomes `/?new=1`; the page does not navigate to `/organizer`.
- Given a logged-in user who opens `/?new=1` directly or refreshes it, then Home loads with the form open.
- Given a logged-out visitor on Home, when they click "Organize a trip", then they go to `/login?next=/?new=1` (the button is a plain link; Home already knows the session).
- Given a logged-out visitor who opens `/?new=1`, then the form does not open (no session; nothing to submit).
- Given a visitor who logs in or signs up from `/login?next=/?new=1`, then they land on `/?new=1` with the form open.
- Given the form open on Home, when the user closes or cancels it (after the existing "Cancel trip / Go back" confirmation when there is input), then it closes, the URL goes back to `/`, and they stay on Home; Back in the browser also closes it.
- Given the form open on Home, when the trip is created, then the form closes, the existing success toast shows, the URL goes back to `/`, and the user stays on Home. The Home feed does not change (the user's own trips are not listed there, since they cannot join their own trip).
- Given POST /api/trips fails (including 401 after an expired session), then the error shows inside the form and the typed data stays, as on the dashboard today.
- The create dialog's own texts (title, description, buttons, discard confirmation, success toast, and any hard-coded field labels it shows) are translated in all 7 locales.
- The dashboard's create flow (`/organizer?new=1`, sidebar "Create Trip", the dashboard button) behaves as today, including close going back to `/organizer`.

## Out of scope

- Other entry points (organizer-profile "Create your first trip" CTA).
- Changing the Home feed to show or hide trips.
- Intercepting/parallel routes.

## Constraints

- ADR 0010: every new or now-visible string in all 7 locale files; parity test must pass.
- ADR 0006 / learnings: every new button/link gets a `data-track`.
- Learnings: e2e only asserts paths that do not need the DB.
- Authorization stays in server-app (`POST /api/trips` with `requireApiUser`); the UI only redirects.
- `next` values go through `safeNext`; `/?new=1` must be accepted by it.
- Reuse `TripFormDialog` / `CreateTripButton`; no second copy of the form.

## Open questions

None.
