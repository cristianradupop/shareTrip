# Plan: Translate trip descriptions in the browser

Spec: [spec.md](spec.md) · Status: approved 2026-12-02

## Approach

The logic goes in a pure module, `server-admin/src/lib/browser-translate.ts`, with no React and no globals inside. The browser API objects are passed in, so vitest can test the module with fakes. A small client component, `components/trips/translatable-text.tsx`, uses it:

- It renders the original text on the server and on the first client render.
- After mount, it feature-detects the APIs and runs detection.
- It shows the button only when `offerFor()` says so.
- On click, it creates the translator with a download monitor and translates line by line, so line breaks survive.

The feed card and the trip page render `<TranslatableText text={trip.theme} ... />` instead of the raw `theme`.

## Options considered

- **Detection with `LanguageDetector` in the browser (chosen).** No server, DB or `shared` change. Risk: short texts detect poorly, so the plan requires confidence ≥ 0.5 and otherwise shows no button.
- **Store the language with each trip:** rejected. It needs a migration, a backfill and a `shared` change.
- **Translate the whole text in one call:** rejected. Newlines may be lost. Translating line by line keeps `whitespace-pre-line`.

## Risks and assumptions

- **API shape (Chrome 138+, Built-in AI).** Unverified against a live browser; check it in VERIFY with desktop Chrome.
  - `LanguageDetector.availability()` and `LanguageDetector.create()`, then `detector.detect(text)`, which returns `[{ detectedLanguage, confidence }]`.
  - `Translator.availability({ sourceLanguage, targetLanguage })` returns `"unavailable" | "downloadable" | "downloading" | "available"`.
  - `Translator.create({ sourceLanguage, targetLanguage, monitor(m) { m.addEventListener("downloadprogress", e => e.loaded) } })`, then `translator.translate(text)`.
  - `create()` needs user activation when a download is required.
- **ADR 0010:** fits. User data stays unstored and unchanged; this only adds a client-side view.
- **Hydration:** the first client render equals the SSR output (the original text, no button). Detection runs in `useEffect`, so the button appears after mount and causes no mismatch.
- **Feed card:** the stretched link covers the card. The button needs `relative z-20`, like the rating badge, and `e.stopPropagation()` is not needed.
- **Learnings applied:**
  - `data-track` on both buttons.
  - Client state holds a status key and the translated string, never a `t()` result.
  - No `#` plural trap.
  - e2e only on DB-free paths, so there is no e2e for this feature.
- **Not tested automatically:** the React component, because there is no jsdom. The pure helpers carry all decisions.

**Shared identifiers**

`lib/browser-translate.ts` exports:
- `type TranslatorApi`, `type DetectorApi`: narrow ambient-like interfaces.
- `getBrowserTranslation(g: unknown): { detector: DetectorApi; translator: TranslatorApi } | null`: feature detection.
- `baseLanguage(tag: string): string`: "zh-Hans", "zh-CN" and "zh-TW" become "zh"; "en-US" becomes "en"; the result is lowercase.
- `pickSource(results: { detectedLanguage: string; confidence: number }[], uiLocale: string, minConfidence = 0.5): string | null`. It returns the source language only when the top result is confident enough and differs from `uiLocale`.
- `offerFor(text, uiLocale, apis): Promise<{ source: string } | null>`. It returns null for empty text, a missing detector, low confidence, the same language, or a pair that is `"unavailable"`.
- `translatePreservingLines(text, translate: (s: string) => Promise<string>): Promise<string>`. Blank lines stay blank.

Message keys, in all 7 files:
- `translate.translate`, `translate.showOriginal`, `translate.note` ("Translated by your browser")
- `translate.downloading` ("Downloading language… {percent}%"), `translate.translating`, `translate.unavailable`
- `privacy.translation` (one sentence)

`data-track` values: `trip-translate`, `trip-show-original`.

## Tasks

- [x] T1 Helpers and keys
  - files: `server-admin/src/lib/browser-translate.ts` and its `.test.ts`; `i18n/messages/*.json` (translate keys plus `privacy.translation`, all 7 written directly)
  - tests:
    - `getBrowserTranslation`: null without the APIs; returns them when present.
    - `baseLanguage` cases.
    - `pickSource`: confident and different gives the source; same language gives null; confidence 0.3 gives null; an empty array gives null; "ro" against the UI locale "ro-RO" gives null.
    - `offerFor`: unavailable gives null; downloadable gives an offer; empty text gives null.
    - `translatePreservingLines` keeps "\n\n" and translates each non-empty line once.
  - done when: tests and parity are green.
- [x] T2 Component and wiring
  - files:
    - `components/trips/translatable-text.tsx` (client), with statuses `idle | downloading | translating | translated | original | failed`.
    - `components/trips/feed-trip-card.tsx`: in the clamped paragraph, the button sits outside the clamp with `relative z-20`.
    - `app/(main)/trips/[id]/page.tsx`: `whitespace-pre-line` is kept.
    - `app/(main)/privacy/page.tsx`: the translation line.
  - done when: `pnpm check` and `pnpm build` are green; the original renders with no button in Playwright Chromium (existing e2e stays green).

## Verification

1. `pnpm check`; then `pnpm build && pnpm e2e`.
2. Manual check in desktop Chrome on the live preview or locally:
   - UI in English with a Romanian description: the button appears, and the first click shows download progress, then the translation and the note.
   - "Show original" toggles back.
   - UI in Romanian with a Romanian description: no button.
   - The feed card button does not open the trip.
3. In Edge or Firefox: no button and no console errors.

## Open questions

None. Decisions (planner recommendations, human asked for a faster process): button on the feed card and the trip page, not admin; detection confidence ≥ 0.5 with no button when unsure; download on click with progress; toggle plus a note; per description, nothing stored; inline "Translation unavailable" on failure; desktop Chrome only, no fallback; a /privacy line; `data-track` only; descriptions only.

## Run notes
