# 0010 UI languages with next-intl and a cookie locale

Status: accepted 2026-12-02 · Source: specs/i18n

## Context

The UI was English only. The spec asks for 7 languages (en, ro, fr, de, zh, da, ru) without changing URLs, and with no new infrastructure (ADR 0002).

## Decision

- `next-intl` 4.15.1 (pinned) in server-admin only, without i18n routing: no `[locale]` segment, no middleware.
- `src/i18n/request.ts` picks the language: a valid `NEXT_LOCALE` cookie, else our own `negotiateLocale(Accept-Language)`, else en. It never writes a cookie.
- Messages are JSON files in `src/i18n/messages/<locale>.json`; en is merged underneath, so a missing key shows English.
- The switcher writes `NEXT_LOCALE` with `document.cookie`, then `router.refresh()`. No route handler, so no new same-origin check.
- `NEXT_LOCALE` is a functional cookie (ADR 0006): it stores only the language the visitor picked, needs no consent, and is listed on `/privacy`.
- Dates and numbers are formatted with the server-resolved locale and `timeZone: "UTC"`, never the browser default, so hydration matches.

## Consequences

- Reading cookies and headers makes every page dynamic; accepted on Hobby.
- Zones not yet translated show English, but shared components (pagination, join action, footer) follow the picked language there.
- A parity test keeps all 7 files on the same keys and placeholders; fr, de, zh, da and ru are best-effort translations until a native speaker reviews them.
- `server-app` and `server-app/src/shared` are untouched.
