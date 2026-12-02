# Plan: Organize a trip opens the create form over Home

Spec: [spec.md](spec.md) · Status: approved 2026-12-02

## Approach
I'll split the dialog part of `CreateTripButton` into an exported `CreateTripDialog` (translated) and reuse it in a new client component `HomeOrganizeButton`. That component keeps the URL and the dialog in step: `open` comes from `useSearchParams().get("new") === "1"`. A click calls `window.history.pushState`, which Next 16 supports and keeps in sync with `useSearchParams` without a server render (`server-admin/node_modules/next/dist/docs/01-app/01-getting-started/04-linking-and-navigating.md`, "Native History API"). `feed-client.tsx` already writes the URL the same way. The Home page calls the cached `getSession()` that MainNav already uses: with a session it renders `HomeOrganizeButton`, without one it renders a plain `<Link href={NEW_TRIP_LOGIN_HREF}>`. The dashboard flow does not change.

## Options considered
- **A (chosen):** URL-driven `HomeOrganizeButton` plus an extracted `CreateTripDialog`. Browser Back closes the dialog for free and Home's server tree never re-renders. Risk: a little history bookkeeping, covered by a pure helper.
- **B:** add `closeHref`/trigger props to `CreateTripButton` with local `open` state. Back would not close the dialog without a manual popstate listener, and the dashboard component gets more branches. Not chosen.
- **C:** `router.push("/?new=1")`. Every open re-runs Home's server render and refetches the feed. Not chosen.

## Risks and assumptions
- **ADRs:** none is broken. ADR 0010: every new string goes into all 7 locale files (en merged underneath) and `parity.test.ts` must pass. ADR 0006: every new or now-translated button gets a `data-track`. There are no server-app, schema or migration changes, and authorization stays in `POST /api/trips`.
- **`safeNext`:** it already accepts `/?new=1` (starts with `/`, not `//`, no control characters or backslashes). Login (`login-form.tsx` `window.location.assign(target)`, and `login/page.tsx` when already signed in) and signup (`signup-form.tsx:135`, plus the login-to-signup link that keeps `next`) already return to it. No change needed there; the test pins it.
- **History:** close calls `history.back()` only if this component pushed the entry (`pushedRef`). Otherwise it calls `history.replaceState(homeNewTripUrl(location.search, false))`, so a direct `/?new=1` or a post-login landing never leaves the site.
- **Feed filters (assumption):** `homeNewTripUrl` keeps other query params, because `feed-client.tsx:77` treats a changed filter query as an external change and would reset the feed. With filters active, the URL is `/?city=X&new=1` and close goes back to `/?city=X`. The spec's `/?new=1` and `/` are the no-filter case.
- **No refresh on Home:** Home passes `refreshOnCreate={false}`, because the feed does not change (spec). The dashboard keeps `router.refresh()`.
- **Edit dialog:** the shared form internals (labels, buttons, placeholders, select options) become translated in the edit dialog too. The edit dialog's own title and toast stay English.
- **Analytics ids:** the `data-track` ids are shared by create and edit.
- **Learnings that apply:**
  - Rule "data-track on every button/link/select in a translated component, SelectTrigger included": T4 and T5 add them.
  - Rule "keep the key in state, call t() when rendering": the toast calls `t()` at call time and nothing translated is stored in state. `photoError` stays a raw English string (out of scope, see open questions).
  - Rule "e2e only asserts paths that fail before any DB access": both new e2e tests run with no cookie, so `getSession` returns null without a fetch and no query runs.
  - Rule on unsplash covers and `remotePatterns` (local UI check): see Verification.
  - Rule "unstage files the plan does not name": the untracked `specs/analytics-consent/screenshots/*` must stay out of the commit.
  - No other learning applies; `main-nav.tsx` is not touched.
- **Unverified:** that `SelectTrigger`, `AlertDialogCancel` and `AlertDialogAction` forward a `data-track` prop. Both are shadcn wrappers on Base UI that spread props; the coder should check.

## Tasks
- [x] **T1 URL helper.**
  - Files: new `server-admin/src/lib/new-trip-url.ts` and `new-trip-url.test.ts`; `server-admin/src/lib/safe-next.test.ts` (add `"/?new=1"` to the accepted list).
  - Exports:
    - `NEW_TRIP_LOGIN_HREF = "/login?next=%2F%3Fnew%3D1"`
    - `homeNewTripUrl(search: string, open: boolean): string` (sets or deletes `new=1`, keeps other params, returns `"/"` when nothing is left)
    - `isNewTripOpen(params: { get(name: string): string | null }): boolean`
  - Tests:
    - `("", true)` gives `/?new=1`
    - `("?city=Paris", true)` gives `/?city=Paris&new=1`
    - `("?new=1", false)` gives `/`
    - `("?city=Paris&new=1", false)` gives `/?city=Paris`
    - opening twice still gives one `new=1`
    - `new URL(NEW_TRIP_LOGIN_HREF, "http://x").searchParams.get("next") === "/?new=1"`, and `safeNext` returns it unchanged
    - `isNewTripOpen` is true only for `"1"`
  - Done when: `pnpm test:file server-admin/src/lib/new-trip-url.test.ts` passes.
- [x] **T2 Messages.**
  - Files: `server-admin/src/i18n/messages/{en,ro,fr,de,zh,da,ru}.json`.
  - New keys under `organizer.createTrip`:
    - `title` "Trip details"
    - `description` "Please insert the trip details below. All fields are required."
    - `submit` "Create", `pending` "Creating…"
    - `discardDescription` "Are you sure you want to cancel this trip? Your data for this trip will be lost"
    - `keep` "Go back", `discard` "Cancel trip"
    - `created` "Your trip was created and shared with the community"
  - New keys under `organizer.tripForm`:
    - `coverPhoto`, `choosePhoto`, `replacePhoto`, `photoHint`, `previewAlt`
    - `town`, `country`, `departureDate`, `returnDate`, `returnHint`
    - `travelers`, `gender`, `budget`, `currency`, `transport`
    - `theme`, `themePlaceholder`, `choose`, `close`
  - en values are the current hard-coded text in `trip-form-dialog.tsx`.
  - Tests: `server-admin/src/i18n/parity.test.ts` and `messages.test.ts` pass.
  - Done when: all 7 files have the same keys.
- [x] **T3 Extract `CreateTripDialog`.**
  - Files: `server-admin/src/components/trips/create-trip-dialog.tsx`.
  - New export: `CreateTripDialog({ open, onClose, refreshOnCreate = true }: { open: boolean; onClose: () => void; refreshOnCreate?: boolean })`, which holds `EMPTY`, `onSubmit` and the `TripFormDialog`, with strings from `useTranslations("organizer.createTrip")`.
  - `CreateTripButton` keeps its props and `router.replace("/organizer")` on close. When no `label` is passed, it defaults to `organizer.dashboard.createTrip`, which covers `organizer/trips/page.tsx`.
  - Tests: typecheck. Dashboard behaviour is checked in Verification.
  - Done when: `/organizer?new=1` opens the dialog and close goes to `/organizer`, both as before.
- [x] **T4 Translate the form internals and tag them.**
  - Files: `server-admin/src/components/trips/trip-form-dialog.tsx`.
  - Changes: `useTranslations("organizer.tripForm")` replaces every hard-coded label, hint, placeholder, aria-label, alt and the Close button. Gender and transport options use `enumLabel(useTranslations("enums"), "gender" | "transport", value)` from `server-admin/src/i18n/enum-label.ts`.
  - data-track ids:
    - photo: `trip-form-photo` (the tile), `trip-form-photo-button`
    - selects: `trip-form-gender`, `trip-form-transport`, `trip-form-currency`
    - buttons: `trip-form-close`, `trip-form-submit`
    - discard dialog: `trip-form-discard-keep`, `trip-form-discard-confirm`
  - Tests: typecheck and lint.
  - Done when: with locale ro, the dialog has no English label left (validation messages excepted).
- [x] **T5 Home wiring.**
  - Files: new `server-admin/src/components/trips/home-organize-button.tsx` (`"use client"`, `HomeOrganizeButton({ label }: { label: string })`); `server-admin/src/app/(main)/page.tsx`.
  - HomeOrganizeButton:
    - renders a `<button type="button" data-track="home-organize">` with the current hero link classes and `ArrowBadge`
    - on click: `pushedRef.current = true; history.pushState(null, "", homeNewTripUrl(location.search, true))`
    - renders `<CreateTripDialog open={isNewTripOpen(useSearchParams())} onClose={close} refreshOnCreate={false} />`
  - Home page: `const session = await getSession()`. With a session it renders `<HomeOrganizeButton label={t("organize")} />`; without one, `<Link href={NEW_TRIP_LOGIN_HREF} data-track="home-organize">` with the same classes.
  - Done when: the Behaviour bullets in the spec hold in the running app.
- [x] **T6 e2e.**
  - Files: `e2e/smoke.spec.ts`.
  - Tests (no DB needed):
    - "Organize a trip without a session links to /login with next=/?new=1": on `/`, the link named "Organize a trip" has a `next` param equal to `/?new=1`; clicking it lands on `/login` with the same `next`.
    - "/?new=1 without a session opens no create form": status 200 and `getByRole("heading", { name: "Trip details" })` has count 0. This avoids role=dialog, which the consent banner may use.
  - Done when: `pnpm build && pnpm e2e` is green.

## Verification
- `pnpm check`, then `pnpm build && pnpm e2e`.
- In the app (`pnpm dev`, log in as `alex`):
  - Click "Organize a trip": the dialog opens over Home, the URL is `/?new=1` and the feed does not reload.
  - Browser Back closes it. Refreshing `/?new=1` opens it again.
  - Close with input asks for confirmation first, then the URL is `/`.
  - Switch to ro: the dialog is in Romanian, and the toast is too.
  - `/organizer?new=1` behaves as before.
- Logged out: `/?new=1` shows no dialog. The button goes to `/login?next=%2F%3Fnew%3D1`; logging in lands on `/?new=1` with the form open. The same from signup.
- Prove a real create, and a failed POST keeping the typed data, on the local `tripshare` DB (with the temporary unstaged unsplash `remotePatterns` entry, reverted afterwards), not on live data.

## Open questions
- [nice] The trip form's validation and photo messages (zod messages in `server-app/src/lib/validators.ts` such as "Choose an option", `TRIP_PHOTO_REQUIRED`, `RETURN_BEFORE_DEPARTURE`, `photoFileError`) stay English, because the spec lists only titles, buttons, discard, toast and field labels. Translating them means adding these messages to `VALIDATION_KEYS` in `server-admin/src/i18n/validation.ts` plus `validation.*` keys in all 7 locales. Default: out of scope, as a follow-up.
- [nice] The edit dialog's own title "Edit trip" and toast "Trip updated" (`edit-trip-button.tsx`) stay English. Default: out of scope.

## Run notes
- REVIEW: Escape/outside click closed the trip form without the discard confirmation (pre-existing in TripFormDialog), double Close stacked an extra history entry, 5 MB full-page screenshot → routed onOpenChange through requestClose, guarded close on `?new=1`, resized the screenshot.
- REVIEW fix: writing to a ref received as a prop failed lint (React Compiler "This value cannot be modified") → pass a setter callback (`onCloseRequestChange`) instead.
