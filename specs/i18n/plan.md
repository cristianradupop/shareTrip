# Plan: Multi-language UI (i18n)

Spec: [spec.md](spec.md) · Status: approved 2026-12-01

## Approach
Use next-intl in server-admin without i18n routing.

- `src/i18n/request.ts` (`getRequestConfig`) picks the locale:
  - from a valid `NEXT_LOCALE` cookie;
  - otherwise from our own `negotiateLocale(Accept-Language)`, falling back to en.
  - It never writes a cookie.
  - It deep-merges `en.json` under the locale's messages, so a missing key shows English.
  - It sets `timeZone: "UTC"`.
- The root layout sets `<html lang>`, wraps the app in `NextIntlClientProvider` and builds metadata from `meta.*`.
- Components that are not `async` (including client components such as FeedTripCard and SiteFooter) call `useTranslations`; async pages call `getTranslations`.
- `format.ts` takes an optional BCP-47 locale with default `"en-US"`, so the zones this change does not touch keep today's English output.
- The switcher writes the cookie with `document.cookie`, then calls `router.refresh()`, so the URL stays the same.

## Options considered
- **next-intl, cookie-based, no routing (chosen):** matches the spec (no URL change). Risk: reading cookies and headers makes every page dynamic, so /privacy, /open-source and the auth pages may stop being static. That is acceptable on Hobby.
- **Next's own dictionary plus a `[lang]` segment:** needs URL prefixes, which the spec rules out.
- **Switcher as a route handler that sets the cookie:** needs `checkSameOrigin` plus a network round trip. The `document.cookie` write needs neither (spec Constraints).
- **Switcher analytics through a new `INTERACTIONS` value:** rejected. It changes the `shared` validator, which the spec forbids, and a server-admin build that deploys before server-app would get its batches refused. Use `data-track="language-switcher"` on the trigger instead (a named click, consent-gated, no new field).
- **Translating validation by field plus zod code:** loses the difference between messages such as "Add a lowercase letter" and "Add an uppercase letter". Map the exact English message to a key instead (PR2).

## Risks and assumptions
- **UNVERIFIED: next-intl compatibility.** We have not checked that the latest next-intl peerDependencies allow next 16 and react 19, or that `createNextIntlPlugin` merges with the existing `turbopack.rules` and finds `./src/i18n/request.ts`.
  - Checked 2026-12-01: next-intl 4.16.2 peers allow next ^16 and react ^19. Use **next-intl 4.15.1** (published 2026-11-12; latest releases are under 2 weeks old), pinned exactly.
  - Stop if next 16 is missing. Pin the exact version, as for next and react.
- **UNVERIFIED: tests under vitest.** We assume `createTranslator` from `"next-intl"` runs under vitest `environment: "node"`. The message tests depend on it.
- **UNVERIFIED: Intl output in Node 24.** `formatDateRange` moves to `Intl.DateTimeFormat(locale).formatRange`, with ` ` normalized to a plain space.
  - The existing en-US asserts in `format.test.ts` are the guard.
  - If they fail, keep the current en-US concatenation for `"en-US"` and use `formatRange` only for the other locales.
- **UNVERIFIED: font subsets.** Geist and Geist_Mono get `latin-ext` and `cyrillic`. Instrument_Serif probably offers only `latin-ext` (tsc will flag a bad subset), so Russian quotes fall back to the system serif.
- **Hydration:** dates and numbers are always formatted with the locale resolved on the server and with UTC, never the browser default, so server and client output match (preventing-flash-before-hydration guide).
- **Playwright locale:** set `use.locale: "en-US"` in `playwright.config.ts`. Otherwise detection could switch the existing English smoke asserts to another language on a non-English machine.
- **Mixed pages in other zones:** shared components that also appear in the joiner, organizer and admin zones will follow the chosen language there, while the rest of those pages stays English. This affects ListPagination, JoinAction, OrganizerRatingBadge and the footer. See Open questions.
- **Shared files and ADRs:**
  - The root layout edit stays small.
  - `components/ui` and `server-app/src/shared` are untouched.
  - T1 proposes `docs/adr/0010-i18n-next-intl-cookie-locale.md`.
  - The change fits ADR 0002 (no new infrastructure) and ADR 0006 (a functional cookie, listed in /privacy).
- **Tests that assert the old behaviour:**
  - `rating.test.ts` must be rewritten: it asserts `ratingLabel` ("New organizer", "★ 4.8 (12)") and the English `newOrganizerCopy`.
  - `feed-card.test.ts` does not assert the labels, so removing `seatsLabel`/`spotsLabel` is safe.
  - The existing English e2e asserts stay valid under en-US.
- **Coupling:** `feedCardView` loses its labels, so `feed-trip-card.tsx` and `(main)/trips/[id]/page.tsx:115-118` must both move to `card.seatsTaken` and `card.spotsLeft`.
- **Learnings:**
  - e2e asserts only DB-free paths, so the switcher e2e runs on `/privacy` and `/login`.
  - The same-origin rule is respected: there is no new route handler, only a client-side cookie.
  - `beforeEach` bodies that reset mocks are braced.
  - The other learnings (SQL, drizzle, rate limit, backfills) do not apply.

**Shared identifiers**
- `server-admin/src/i18n/config.ts` (no server-only) exports:
  - `LOCALES = ["en","ro","fr","de","zh","da","ru"] as const`, `type Locale`, `DEFAULT_LOCALE = "en"`;
  - `LOCALE_COOKIE = "NEXT_LOCALE"`, `LOCALE_COOKIE_MAX_AGE = 31_536_000`;
  - `LOCALE_LABELS: Record<Locale, {code: string; name: string}>` (EN — English … RU — Русский);
  - `INTL_LOCALE: Record<Locale, string>`: en→"en-US", ro→"ro-RO", fr→"fr-FR", de→"de-DE", zh→"zh-CN", da→"da-DK", ru→"ru-RU";
  - functions `isLocale(v): v is Locale`, `negotiateLocale(acceptLanguage: string|null): Locale`, `resolveLocale(cookie: string|undefined, acceptLanguage: string|null): Locale`, `localeCookie(locale: Locale, secure: boolean): string`.
- Messages live in `server-admin/src/i18n/messages/<locale>.json`.
- Top-level namespaces:
  - PR1: `meta, nav, language, footer, home, feed, card, enums, rating, join, pagination, trip, organizer, privacy, openSource`;
  - PR2: `auth, validation`.
- Fixed keys:
  - `card.spotsLeft` "{count, plural, one {# spot left} other {# spots left}}";
  - `card.seatsTaken` "{taken} of {total} seats taken";
  - `card.full`, `card.new`;
  - `rating.label` "★ {average} ({count})", `rating.newOrganizer`, `rating.reviews` (plural);
  - `feed.newTrips` (plural), `home.destinations` (plural);
  - `enums.transport.<plane|car|bus|train|ship|other>`, `enums.gender.<mixed|female|male>`, `enums.accountGender.<female|male|unspecified>` (PR2).
- Switcher: `LanguageSwitcher({ variant: "header" | "footer" })` in `server-admin/src/components/language-switcher.tsx`.

## Tasks
- [x] T1 (PR1) Infra
  - files: `server-admin/package.json`, `next.config.ts`, `src/i18n/{config.ts,request.ts,config.test.ts,parity.test.ts}`, `src/i18n/messages/*.json` (en.json with `meta` only; the other 6 start as copies of en), `src/app/layout.tsx` (lang, provider, generateMetadata, font subsets), `playwright.config.ts`, `docs/adr/0010-*.md`
  - tests:
    - `negotiateLocale`: zh-TW, zh-HK and zh-* → zh; q-weights; "fr-CA,de;q=0.9" → fr; garbage or null → en.
    - `resolveLocale`: a valid cookie beats the header; an unknown cookie falls back to detection.
    - `localeCookie` string: path=/, max-age, SameSite=Lax, Secure only when `secure`.
    - Parity test: identical flattened keys across the 7 files, and identical `{placeholder}` sets per key.
  - done when: `pnpm check` and `pnpm build` pass, and `<html lang>` follows the cookie or the header.
- [x] T2 (PR1) Fix the full PR1 key set in en.json and make the helpers locale-aware
  - files: `src/i18n/messages/en.json` (and copies in the 6 others), `src/lib/format.ts` (+ test), `src/lib/feed-card.ts` (drop `seatsLabel`/`spotsLabel`), `src/lib/rating.ts` (+ test: `formatAverage(avg, locale="en-US")`; `newOrganizerCopy` → `{ variant: "self"|"visitor"; ctaHref }`), `src/i18n/messages.test.ts`
  - tests:
    - en plurals: "1 spot left"/"6 spots left", "1 review"/"12 reviews", and `rating.label`.
    - `formatDay`, `formatDateRange` and `formatMoney` with "de-DE" (output contains "März" and "1.250 €").
    - The existing en-US asserts stay unchanged.
  - done when: all tests are green.
- [x] T3 (PR1) Switcher, header and footer
  - files:
    - `src/components/language-switcher.tsx`: DropdownMenu plus RadioGroup, Globe icon plus the code, the current language marked. `data-track="language-switcher"` goes on the trigger only. The items must not be `<a>` or `<button>`, so the chosen language is never logged.
    - `main-nav.tsx`: the switcher next to Login or the avatar, and the nav labels.
    - `site-footer.tsx`: the compact variant and the footer texts.
  - tests (e2e on `/privacy`, with tt_consent preset):
    - Picking DE in the footer switcher sets `NEXT_LOCALE=de` and `html[lang=de]`, and the URL stays the same.
    - With `test.use({ locale: "ro-RO" })`, `html[lang=ro]` and no NEXT_LOCALE cookie.
  - done when: e2e is green on desktop and mobile.
- [x] T4 (PR1) Home and feed
  - files:
    - `(main)/page.tsx`: hero, quotes (authors kept), image alts, Upcoming, About steps, Contact, forbidden notice.
    - `components/trips/{feed-trip-card,feed-client,join-action}.tsx`: their texts and their own toasts only; `res.error` stays as the server sends it.
    - `components/list-pagination.tsx`, `components/ratings/organizer-rating-badge.tsx`, `components/verified-badge.tsx`.
    - Dates and money go through `format*(…, INTL_LOCALE[useLocale()])`. Enums go through `enums.*`, and an unknown value is shown as is.
  - done when: Home renders fully in ro, and the existing e2e still pass.
- [x] T5 (PR1) Remaining main pages
  - files:
    - `(main)/trips/[id]/page.tsx`, `(main)/organizers/[id]/page.tsx`, `components/ratings/new-organizer-hero.tsx`.
    - `(main)/privacy/page.tsx`: all text, plus a new `NEXT_LOCALE` row (language you picked, Necessary, 1 year).
    - `(main)/open-source/page.tsx`: page chrome plus a next-intl row.
    - Titles and descriptions through `generateMetadata` and `getTranslations`.
  - done when: `<title>` is localized on these pages.
- [x] T6 (PR1) Translate ro, fr, de, zh, da, ru from the fixed en.json
  - files: the 6 json files, `messages.test.ts`
  - tests: parity; ru `card.spotsLeft` for 1, 3, 5 and 21 uses the one/few/many forms; zh, da and de render without throwing.
  - done when: `pnpm check` is green, and nothing overflows at 360px and desktop width (DE, RU, ZH) in the header, switcher, card, badges and buttons.
- [x] T7 (PR2) Auth pages and validation
  - files:
    - `(auth)/{login,signup,forgot-password,reset-password}/page.tsx`, `(auth)/layout.tsx`, `components/auth/*.tsx`.
    - `src/i18n/validation.ts`: `VALIDATION_KEYS: Record<string,string>` maps each English shared message to a `validation.*` key; `useValidationMessage(): (msg?: string) => string | undefined` returns an unknown message unchanged.
    - en.json: `auth`, `validation`, `enums.accountGender`, and `auth.idCheck.<IdCheckCode>` for ID_CHECK_MESSAGES.
  - tests (`validation.test.ts`): feed bad inputs to loginSchema, signUpFormSchema, forgotPasswordSchema and resetPasswordFormSchema (plus PASSWORDS_DIFFER, RESET_LINK_INVALID, RESET_REQUEST_SENT and PASSWORD_RESET_DONE), and assert that every issue message maps to an existing en key.
  - done when: the forms show localized errors, and the existing English auth e2e stay green.
- [x] T8 (PR2) Translate the auth and validation keys in the 6 locales
  - tests: parity; e2e on `/login` with `locale: "fr-FR"` gives `html[lang=fr]` and a heading other than "Welcome back".
  - done when: `pnpm check` and `pnpm e2e` are green.

## Verification
1. `pnpm check`; then `pnpm build && pnpm e2e`.
2. In `pnpm dev` (read-only, logged out and logged in as alex), check:
   - A first visit with browser language ro shows Romanian, and no NEXT_LOCALE cookie is set.
   - Picking each of the 7 languages in the header and in the footer keeps the same URL, changes `<html lang>` and the title, and keeps the feed's loaded pages.
   - Home at 360px and 1440px in de, ru and zh: no overflow.
   - /privacy lists NEXT_LOCALE.
   - With analytics accepted, a click on the switcher sends a `language-switcher` click event and nothing that carries the locale.
3. Per learnings, a local feed check needs the temporary unsplash remotePattern, never committed.

## Open questions
- Decided 2026-12-01 (human): if Russian causes real problems (overflow, broken rendering, failing checks that are not just the untranslated file), drop `ru` from LOCALES and the switcher and tell the human; the quotes falling back to the system serif (Instrument Serif has no Cyrillic) is known and accepted.
- Decided 2026-12-01 (human): accept the mix: shared components in the joiner/organizer/admin zones follow the picked language until those zones are translated.
- The PR description says fr, de, zh, da and ru are best-effort; the human reviews en and ro before merge.

## Run notes
- VERIFY/REVIEW round 1: zh `home.destinations` printed the number twice (ICU `#` after a number the page already shows), the anonymous 360px header clipped the Login button (logo wordmark + switcher + toggle), switcher items lacked the "DE — Deutsch" code, some in-scope strings and alts stayed English, untagged buttons were logged by translated text, next-intl's skipped build scripts were implicit → tests added (no `#`, merge fallback, join label coverage, item label), wordmark sr-only below sm, data-track added, allowBuilds false; re-verified at 360px in 5 locales.
- REVIEW PR2 round 1: the signup gender SelectTrigger had no data-track (learnings rule hit again, third time), the password toggle aria-label was hard-coded English, the fr-FR e2e only asserted "not English" → data-track added, toggle translated in 7 files, e2e asserts the fr.json text. The "email > 254 chars untranslated" finding was wrong (the .max issue reuses the custom message) and stays as a regression test.
- REVIEW PR2 round 2: translated strings stored in client state (login wrongCredentials, signup photo/id errors, idNotice) stayed in the old language after a footer switch, because router.refresh() keeps client state → store keys/codes in state and translate at render time.
