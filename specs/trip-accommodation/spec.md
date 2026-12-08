# Accommodation details on a trip

Source: colleague feedback 2026-12-08 ("Mai multe informații despre cazare"). PR 3 of 4, after specs/traveler-profile (#103) and specs/trip-participants (#104).

## Problem

A trip shows dates, budget, transport and a free description, but nothing structured about where people sleep. The feedback asks for the type of place, category, conditions, facilities, location and room type, since they are known when the price is set and matter for an informed decision. Organizers can now fill optional accommodation fields; the trip page shows them.

## Behaviour

- Given an organizer creating or editing a trip, when they open the form, then an optional "Accommodation" section offers: type (hotel, apartment, guesthouse, hostel, camping, own), category (1–5 stars), room type (single, double, shared), facilities (any of: wifi, breakfast, parking, pool, kitchen, ac, private_bathroom, pets, washing_machine, accessible), location/address (free text, max 200 characters) and a link (optional).
- Every accommodation field is optional: a trip saved with none of them is valid, and every existing trip stays valid and unchanged.
- The link is accepted only when it is an absolute `http` or `https` URL (any domain, max 500 characters); anything else (e.g. `javascript:`, `data:`, plain text) is refused with 400 and nothing is saved.
- An unknown type, room type or facility key, or a category outside 1–5, is refused with 400.
- Given type "own" (each traveler books their own), then the form hides the other accommodation fields and the server stores them empty (null / no facilities), whatever was sent.
- Given a trip with accommodation, when anyone opens /trips/[id], then an "Accommodation" section shows the type, stars, room type, facilities (translated labels), location, and the link as an external link that opens in a new tab with `rel="nofollow noopener noreferrer ugc"`, showing the link's hostname.
- Given type "own", then the section shows one line: "Everyone arranges their own accommodation".
- Given a trip with no accommodation fields, then the section is not shown.
- Editing records the changed accommodation field names in the existing `trip.edited` audit event; creating stays one `trip.created` event.
- The feed cards and the trip lists are unchanged.

## Out of scope

- Accommodation on feed cards and organizer/joiner lists; filtering by accommodation; free-text "other" facility; price per room.

## Constraints

- CLAUDE.md release rule: migration 0012 additive and backward compatible (nullable columns, `text[]` defaulting to empty); generated with `pnpm db:generate`.
- ADR 0005: validation in server-app (`tripSchema`, `readTripForm`), shared types DB-free; ADR 0010: all new labels in 7 locales (the trip form is translated via `organizer.tripForm` + enums).
- Multipart: facilities as repeated keys read with `getAll`; `toTripFormData` must not `String()` an array.
- Learnings: run the new SQL on local Postgres before gate 2; `data-track` on every new control (Base UI selects included); no `setError(t(...))`.
- The trip form (`trip-form-dialog.tsx`) and the trip handlers are the colleague's zone / shared files: flag them in the PR.

## Open questions

None.
