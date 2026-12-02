# Plan: Translate the Joiner zone (and the shared chat/profile components)

Spec: [spec.md](spec.md) · Status: approved 2026-12-02

## Approach
Add one `joiner` namespace to `server-admin/src/i18n/messages/en.json`, plus a few `rating.*` keys for the review form. Copy the new keys in English into the other 6 files at the same time, so parity stays green after every task. Then translate the joiner files the same way as PR1:

- Async pages use `getTranslations`, `getLocale` and `generateMetadata`.
- Non-async and client components use `useTranslations` and `useLocale`.
- Dates go through `formatDateRange(…, INTL_LOCALE[locale])`.
- Nav items and quick-guide steps keep keys or ids and call `t()` when rendering.

The duplicated request-status styles and labels move into one `RequestStatusBadge`, and the trip-card label becomes a pure helper. PR B (T6–T8, on a separate branch after PR A, approved by the colleague) adds the `chat` and `profile` namespaces and a locale-aware `formatChatTime`.

## Options considered
- **Status labels.** Chosen: one `RequestStatusBadge` component plus a pure `joinerTripStatus` helper, so the styles and labels live in one place and the helper can be unit-tested. The cost is one small new file. Rejected: a label map shared from `lib/joiner.ts`, because the style map would still be duplicated.
- **`RateOrganizerForm`** (in `components/ratings`, used only by `/joiner/trips/[id]`). Chosen: translate it in PR A, since it is the spec's "review section". Rejected: leaving it out, which would keep the page half English.
- **`LogoutButton`** (shared, in `components/user-menu.tsx`). Chosen: `joiner-nav` passes it translated `children`, so `user-menu.tsx` stays untouched. Rejected: editing `user-menu.tsx`, which is a shared file, in PR A.

## Risks and assumptions
- **ADR 0010:** the change fits. After PR B, the organizer pages stay English but show the translated chat and profile components, which the ADR accepts. In PR B, update the CLAUDE.md sentence "Joiner, organizer and admin zones are still English" to say Joiner is translated. CLAUDE.md stays under 200 lines.

**Shared identifiers**

`lib/joiner.ts`:
- `REQUEST_STATUSES = ["pending","approved","declined"] as const`
- `JOINER_TRIP_STATUSES = ["upcoming","full","completed","cancelled"] as const`
- `type JoinerTripStatusKey`
- `joinerTripStatus(trip: Pick<JoinerTrip,"status"|"departureDate">, today: string): JoinerTripStatusKey`. It checks in this order: cancelled, then departed (completed), then full, else upcoming. This keeps today's rule.

`components/joiner/request-status-badge.tsx`:
- `RequestStatusBadge({ status }: { status: JoinerRequest["status"] })`

Message keys:
- Status keys: `joiner.status.request.<pending|approved|declined>` and `joiner.status.trip.<upcoming|full|completed|cancelled>`.
- Sub-namespaces under `joiner`:
  - `meta` (dashboard, trips, tripDetail, requests, messages, profile, settings)
  - `nav`, `dashboard`, `trips`, `tripDetail`, `requests`, `messages`, `profile`, `settings`
  - `card`, `cancel`, `guide`, `strength`
  - `organizedBy` "Organized by {name}"
- `joiner.requests.pending` = "{count, plural, one {# request is awaiting a reply.} other {# requests are awaiting a reply.}}". The `#` is fine here because the number appears only in this sentence. The hint and the "caught up" text get their own keys.
- `joiner.nav.unread` is a plural used as an aria-label.
- `joiner.guide.<profile|request|chat>.<title|hint|cta>`, plus `guide.label`, `guide.dismiss`, `guide.eyebrow`, `guide.title` and `guide.done`.
- New `rating.stars` (a plural, for the aria-label of the star buttons) and `rating.form.<prompt|choose|thanks|comment|commentPlaceholder|submit|group>`.
- Reused: `rating.outOfFive`, `nav.logout`, `nav.myProfile`.

`data-track` values:
- Nav links: `joiner-nav-<dashboard|trips|requests|messages|profile|settings|discover>` and `joiner-nav-logout`.
- Header and menu: `joiner-header-messages`, `joiner-header-notifications`, `joiner-header-profile`, `joiner-sidebar-profile`, `joiner-mobile-profile`, `joiner-menu-toggle`.
- Dashboard: `joiner-explore`, `joiner-summary-<trips|upcoming|pending>`, `joiner-all-trips`, `joiner-discover`, `joiner-all-requests`.
- Trips page: `joiner-find-trip`, `joiner-trips-filter-<all|past>`, `joiner-explore-community`.
- Requests page and trip detail: `joiner-requests-discover`, `joiner-trip-back`.
- Cards: `joiner-trip-view`, `joiner-trip-chat`, `joiner-request-view`, `joiner-request-ask`.
- Cancel dialog: `joiner-request-cancel`, `joiner-request-cancel-keep`, `joiner-request-cancel-confirm`.
- Quick guide and profile strength: `joiner-guide-dismiss`, `joiner-guide-<id>`, `joiner-profile-strength`.
- Rating form: `rate-star-<n>`, `rate-submit`.

**Unverified**
- That `AlertDialogCancel`/`AlertDialogAction` (Base UI) forward `data-track` to the DOM. Check this in VERIFY.
- The exact ICU output of `formatChatTime`. Tests use `toMatch` after normalizing U+202F and U+00A0 to a plain space.

**Coupling**
- `joiner-trip-card` and `joiner-request-card` render on `/joiner`, `/joiner/trips` and `/joiner/requests`, so each needs `useLocale` for its dates.
- `ProfileStrengthCard` sits inside the client `JoinerShell`.
- The status badge appears in `joiner-request-card`, which is fed by `requests` on `/joiner` and `/joiner/requests`. It also appears on `trips/[id]`, fed by `JoinerTripDetailResponse.trip.myStatus`.
- `EXAMPLE_TRIPS` values stay untouched.
- PR B:
  - `chat-time.tsx` is the only caller of `formatChatTime`.
  - `accountGenderLabel` must stay, because `trips/trip-requests-dialog.tsx` (organizer zone) and `format.test.ts` still use it.
  - `enum-label.ts` gets an `"accountGender"` kind.

**Existing tests that assert the old behaviour:** none.
- `format.test.ts` (accountGenderLabel) and `join-action.test.ts` stay as they are.
- `chat.test.ts` does not test `formatChatTime`.
- The e2e check that `/joiner/settings` redirects to `/login` still holds.

**Learnings**
- Every button, link and select needs a `data-track`, including the gender `SelectTrigger` in PR B. The ids are listed above.
- Store keys, not translated text, in client state. Nav items and guide steps hold ids. In PR B, the two English `setError` calls in `id-verification-card` become codes, and `res.error` stays raw.
- Do not print `#` when the number is already shown. The SummaryCard labels have no plural and no number.
- e2e only on DB-free paths, so the joiner pages get unit tests and a manual check, not new e2e.
- A local UI check needs a temporary, uncommitted unsplash `remotePattern`, because the dashboard suggestions use FeedTripCard.
- Use `andrei` for request rows, because `alex` has none.
- `pnpm dev` writes to the live DB. Only open the cancel dialog and press Keep; never submit a rating.
- `beforeEach` bodies that reset mocks need braces.
- The SQL, drizzle and rate-limit learnings do not apply.

## Tasks
- [x] T1 (PR A) Keys, helpers and tests
  - files: `server-admin/src/i18n/messages/en.json` (the full `joiner` namespace and the `rating` additions, with the same English copied into the other 6 files); `server-admin/src/lib/joiner.ts` and `joiner.test.ts`; `server-admin/src/i18n/messages.test.ts`
  - tests:
    - `joinerTripStatus`: cancelled beats departed; departed gives completed even when the trip is full; full; upcoming.
    - Every value in `REQUEST_STATUSES` and `JOINER_TRIP_STATUSES` has a key in en.
    - Every `quickGuideState` step id has title, hint and cta keys.
    - en `joiner.requests.pending`: 1 gives "1 request is awaiting a reply.", 3 gives "3 requests are…".
    - The `rating.stars` plural.
  - done when: `pnpm check` is green.
- [x] T2 (PR A) Joiner components
  - files: `components/joiner/{request-status-badge (new), joiner-trip-card, joiner-request-card, cancel-request-button, quick-guide, profile-strength-card}.tsx`, `components/ratings/rate-organizer-form.tsx`
  - changes: `STEP_COPY` becomes `STEP_HREF` plus `t()`; the toasts go through `t()`; `data-track` is added.
  - done when: no English literals remain in these files, and dates use the locale.
- [x] T3 (PR A) Nav and pages
  - files:
    - `components/joiner/joiner-nav.tsx`: items hold a `key` instead of a label; `LogoutButton` gets translated children.
    - `app/(joiner)/joiner/{page, trips/page, trips/[id]/page, requests/page, messages/page, profile/page, settings/page}.tsx`
  - changes:
    - `generateMetadata` reads `joiner.meta.*`.
    - The requests banner uses the plural.
    - `trips/[id]` uses `RequestStatusBadge` and `rating.outOfFive`.
  - done when: in ro, every joiner page and its `<title>` is Romanian, except user data and the shared chat and profile components.
- [x] T4 (PR A) Translate ro, fr, de (agent 1, in parallel with T5)
  - files: `messages/{ro,fr,de}.json`, only the `joiner` and new `rating` keys
  - done when: parity is green.
- [x] T5 (PR A) Translate zh, da, ru (agent 2)
  - files: `messages/{zh,da,ru}.json` and `messages.test.ts`
  - tests: ru `joiner.requests.pending` for 1, 3, 5 and 21 uses the one/few/many forms; zh and da render without throwing.
  - done when: `pnpm check` is green.
- [x] T6 (PR B, a new branch after PR A merges) Keys and `formatChatTime`
  - New keys in en.json, with English copies in the other 6:
    - `chat.*`: list, pane, crew drawer, bubble, inbox.
    - `profile.*`: form, card, ID card, password form.
    - `validation.*` for any message from `profileSchema`/`changePasswordSchema` not yet in `VALIDATION_KEYS`.
  - `formatChatTime(iso: string, now: Date = new Date(), locale = "en-US")`:
    - time format `{hour:"numeric", minute:"2-digit"}`, date format `{day:"numeric", month:"short"}`;
    - spaces normalized to a plain space.
  - `enumLabel` gets an `"accountGender"` kind.
  - tests (dates built from local components, so they don't depend on the time zone):
    - en today gives "3:45 PM", ro gives "14:05", ro on another day gives "2 dec.", de contains "Dez".
    - Invalid input gives "".
    - `validation.test.ts`: the new schema messages map to existing en keys.
  - done when: `pnpm check` is green.
- [x] T7 (PR B) Chat and profile components
  - files: `components/chat/*.tsx` (ChatTime passes `INTL_LOCALE[useLocale()]`), `components/profile/*.tsx`
  - changes:
    - The profile card shows gender through `enums.accountGender` and "Not set" through a key.
    - The ID card's errors become codes.
    - The profile and password forms use `useValidationMessage`.
    - `data-track` everywhere, including the gender `SelectTrigger`.
  - done when: `/joiner/messages`, `/joiner/profile` and `/joiner/settings` are fully localized.
- [x] T8 (PR B) Translate the `chat`, `profile` and new `validation` keys (two agents: ro/fr/de and zh/da/ru), and update the CLAUDE.md Languages sentence
  - done when: parity and `pnpm check` are green.

## Verification
1. `pnpm check`; then `pnpm build && pnpm e2e`.
2. Local UI check in `pnpm dev`, with the temporary unsplash pattern, read-only:
   - Sign in as alex; use andrei for `/joiner/requests` and `/joiner/trips/[id]`.
   - Switch to ro, de, ru and zh with the footer switcher, and check at 360px and 1440px:
     - nav (sidebar and mobile menu) and header;
     - dashboard;
     - trips (All/Past, example cards);
     - requests (the banner with 1 vs many);
     - trip detail (status badge, review);
     - the cancel dialog (press Keep).
   - `<title>` follows the language and dates follow the locale.
   - Nothing overflows, especially the sidebar labels and badges in de/ru.
   - With analytics accepted, a click logs its `data-track` id, not translated text.
3. PR B:
   - Chat times in en (12h) and ro (24h, "2 dec.").
   - Profile gender in ro.
   - The organizer messages, profile and settings pages show the translated components.
4. Afterwards: `git checkout -- server-admin/next.config.ts`.

## Open questions
- Decided 2026-12-02 (human): JoinerShell's header gets the `LanguageSwitcher` (variant "header" or a compact fit for the light header, next to the Messages/Notifications icons) in T3; it must fit at 360px (measure like the main-nav learning).
- RateOrganizerForm was built in specs/organizer-ratings for the Joiner zone, so it is translated in PR A.

## Run notes
- REVIEW PR A round 1: stray untracked files (trips.ts.fixed, session-workspace/, specs/joiner-dashboard-enhancements/) had ended up staged → unstaged (not deleted, they are the human's); ru/ro status agreement, ru "в {destination}", CLAUDE.md Languages sentence fixed directly.
- IMPLEMENT T6-T8 (PR B): the coder hit the 5-hour rate limit mid-T7 → resumed after the reset; finished in one run.
- REVIEW PR B: the plan's changePasswordSchema validation test was missing, and two dates (ID expiry, birth date) rendered raw ISO → test added, both dates formatted with INTL_LOCALE.
