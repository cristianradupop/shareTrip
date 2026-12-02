# Multi-language UI (i18n)

Source: human brief, 2026-12-01 (next-intl, 7 locales, cookie-based, language switcher on the Home header)

## Problem

The whole UI is hard-coded English with en-US dates and money, and `<html lang="en">` is fixed, while the demo audience and users are not all English speakers. We add 7 UI languages (en default, ro, fr, de, zh Simplified, da, ru) with a visible switcher, localized dates, numbers and plurals, without changing any URL.

## Behaviour

- Given a first visit with no `NEXT_LOCALE` cookie, when a page renders, then the locale is the best match of the browser's `Accept-Language` among the 7 (zh-TW/zh-HK and any zh-* → zh; no match → en), and no cookie is written.
- Given the Home header (desktop and at 360px mobile width), then a `LanguageSwitcher` shows a globe icon and the current code (e.g. `EN`) next to Login / Sign up or the user's avatar; it opens a list of the 7 languages in native names (EN — English, RO — Română, FR — Français, DE — Deutsch, ZH — 中文, DA — Dansk, RU — Русский), the current one marked.
- Given the site footer on any page, then a compact switcher with the same list is shown.
- When the user picks a language, then the `NEXT_LOCALE` cookie is set (1 year, path /, SameSite=Lax), the page re-renders in that language without a URL change and without losing scroll-free state, and later visits use the cookie over `Accept-Language`. An unknown cookie value falls back to detection.
- Given a locale, then `<html lang>` equals it, and the translated pages' `<title>` and meta description are in that language.
- Translated in this change (PR1): header, Home (hero "Explore. Plan. Travel together.", quotes with author names kept, Upcoming/feed, filters "All cities", "Per page", toasts, About steps, Contact), feed trip card (budget, seats taken, spots left, Full, New, Verified user, organizer rating badge, Join and its states), `/trips/[id]`, `/organizers/[id]`, `/privacy`, `/open-source` page chrome, footer, list pagination, and enum labels (gender, transport). PR2: auth pages (login, signup, forgot/reset password) and their client-side form validation messages.
- Plurals follow the locale's rules via ICU messages (e.g. "1 spot left" / "6 spots left", Russian one/few/many, "1 review" / "12 reviews"); dates, numbers and money use the locale's formats; money keeps the trip's own currency (no conversion).
- Never translated: user data (trip themes, city/country names, user names, review comments), server-app error messages shown in toasts, emails.
- Given all 7 message files, then they have exactly the same keys (a test enforces parity); a missing key falls back to English.
- Given German/Russian (longest) or Chinese text, then the header, switcher, trip card, badges and buttons on Home do not overflow or break alignment at 360px and desktop widths.
- Zones joiner, organizer and admin stay English (en fallback) until later PRs.
- Analytics records only the switcher click as a named interaction (consent-gated, no new field).

## Out of scope

Joiner/organizer/admin zone texts; server-app error codes or translated API errors; translated emails; localized city names; URL locale prefixes; a CJK web font; translating user content.

## Constraints

- Next 16.4 (read `server-admin/node_modules/next/dist/docs/01-app/02-guides/internationalization.md` and `preventing-flash-before-hydration.md`); `next-intl` must support Next 16 / React 19; new dependency only in server-admin; free hosting (ADR 0002).
- `NEXT_LOCALE` is written only on a manual pick, is a functional cookie (no consent needed), and must be listed in the `/privacy` cookie table (ADR 0006, CLAUDE.md). Setting it from a route handler needs `checkSameOrigin`-style protection (learnings); a client-side `document.cookie` write needs none.
- Root layout, `components/ui` and `server-app/src/shared` are shared files: keep edits small; `shared` validators are not changed (client maps zod issues to message keys).
- Fonts: add `latin-ext` and `cyrillic` subsets; Chinese uses system fonts.
- e2e only asserts DB-free paths (learnings): a switcher test uses `/login` or `/privacy`.
- Translations: the agent writes all 7 files; the human reviews en and ro before merge; fr, de, zh, da, ru are best-effort and noted in the PR.
- Two PRs: PR1 (setup, 7 files, switcher, header, Home, card, footer, main pages, /privacy), PR2 (auth pages + form validation).

## Open questions

None.
