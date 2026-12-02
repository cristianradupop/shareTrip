# Translate the Joiner zone (and the shared chat/profile components)

Source: human request 2026-12-02 ("traduce si zona Joiner"); follows specs/i18n (ADR 0010).

## Problem

Main, auth and the shared feed components are translated, but the Joiner zone (the human's own) is still English, so a joiner who picks a language sees a mixed page as soon as they sign in. The chat and profile components it uses are shared with the Organizer zone (the colleague's).

## Behaviour

- PR A (this branch, Joiner-owned files): given a picked locale, the joiner pages render in it: dashboard (`/joiner`), `/joiner/trips` (filters, empty states), `/joiner/trips/[id]` (status, review section), `/joiner/requests` (pluralised banner), `/joiner/messages`, `/joiner/profile` and `/joiner/settings` page chrome, and `components/joiner/*` (nav incl. aria/title labels, trip card, request card, cancel-request dialog and toasts, quick guide, profile-strength card).
- Status labels (Awaiting organizer / Approved / Not approved, Cancelled / Completed / Full / Upcoming) live in one namespace and are used by both the trip detail page and the cards.
- Dates and money on joiner pages use `format*(…, INTL_LOCALE[locale])`; page titles come from `generateMetadata` + `getTranslations`.
- Every button, link and select in these files has a `data-track` (learnings); client state stores keys, not translated text (learnings).
- `EXAMPLE_TRIPS` city, country and organizer names stay as they are (like user data); only the text around them is translated.
- PR B (separate branch, after PR A; the colleague approves before merge): translate `components/chat/*` and `components/profile/*` (profile form, profile card incl. gender via `enums.accountGender`, ID verification card, change-password form), and make `formatChatTime` (`lib/chat.ts`) follow the locale via `INTL_LOCALE` (en 12h "3:45 PM", ro "14:05", "2 dec."). These change the organizer messages, profile and settings pages too.
- All 7 message files keep identical keys and placeholders (parity test); new keys are translated in all 7.

## Out of scope

Organizer-zone pages and `components/organizer/*`; admin zone; server-app error text; emails; translating EXAMPLE_TRIPS names.

## Constraints

- ADR 0010, CLAUDE.md "Languages" paragraph and the specs/i18n decisions still hold (agent writes all 7 translations, the human reviews en and ro; fr/de/zh/da/ru best-effort).
- The Joiner zone is the human's; PR B touches shared components used by the colleague's zone, so it is a separate small PR the colleague approves (CLAUDE.md "Rules for shared files").
- e2e asserts only DB-free paths (learnings): the joiner pages need a session and the DB, so they are covered by unit tests and a manual check, not e2e.
- `specs/joiner-dashboard-enhancements/` is finished work; the dashboard on main is translated as it is.

## Open questions

None.
