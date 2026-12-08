# Plan: Google Translate fallback for trip descriptions

Spec: [spec.md](spec.md) · Status: approved 2026-12-08

## Approach
Add a pure URL builder `googleTranslateUrl(text, locale)` to `server-admin/src/lib/browser-translate.ts`. Add an opt-in prop `googleFallback?: boolean` (default false) to `TranslatableText`, passed only from the trip page. The component finds out whether the browser has the on-device translator with `useSyncExternalStore`, as `ChatTime` does in `server-admin/src/components/chat/chat-time.tsx`; the server snapshot is "unknown", so the server render and hydration show no link. The link shows when the client snapshot is "none" (no Translator API), or when the on-device run ended in `status === "failed"` (in place of the `t("unavailable")` line). The feed gets no new prop and keeps today's behaviour. A new `/privacy` paragraph and new strings in all 7 locales.

## Options considered
- `useSyncExternalStore(subscribe, () => getBrowserTranslation(globalThis) ? "device" : "none", () => "unknown")`: no setState in an effect, React Compiler lint passes, no hydration mismatch, existing pattern in chat-time.tsx. Chosen.
- `useEffect` + `setState(hasApi)`: flagged by the React Compiler / react-hooks lint. Rejected.
- `URLSearchParams`: encodes spaces as `+`; `encodeURIComponent` per value with fixed order `sl=auto&tl=…&op=translate&text=…` is clearer to test. Rejected.

## Risks and assumptions
- Hydration: the link renders only for the client snapshot `"none"`; both server and first client render use `"unknown"`. `subscribe` is a module-level `() => () => {}`.
- When the device translator exists but `planFor` returns null (same language, unsupported pair, unsure detector), nothing is shown, as today. `status === "same"` shows no link either.
- Empty text shows no link (theme is required, so not in practice).
- URL length: theme ≤ 1000 characters; CJK becomes ~9k characters encoded, accepted by browsers and under Google's 5000-character text limit.
- Analytics: `data-track` wins in `describeClickTarget` and query strings are stripped, so the description never reaches our analytics. Nothing goes to Google before a click.
- ADR 0002 respected (no dependency, key or server work); ADR 0010 and ADR 0006 / CLAUDE.md covered by T2.
- Callers: `app/(main)/trips/[id]/page.tsx` (gets the prop) and `components/trips/feed-trip-card.tsx` (unchanged). No component test harness (vitest node-only).
- Learnings: `data-track` on the link; `t()` at render, nothing translated in state; no ref writes or setState in effects; no DB-backed e2e; never stage `server-app/src/data/trips.ts.fixed`, `session-workspace/`, `specs/joiner-dashboard-enhancements/`, `server-app/.env.example`.

## Shared identifiers
- `export function googleTranslateUrl(text: string, locale: string): string` in `server-admin/src/lib/browser-translate.ts` (`baseLanguage(locale)`, then `zh` → `zh-CN`).
- Prop `googleFallback?: boolean` on `TranslatableText`.
- i18n: `translate.google` ("Translate with Google"), `translate.googleTitle` ("Opens Google Translate in a new tab and sends this description to Google"), `privacy.translationGoogle` ("\"Translate with Google\" link on a trip page (browsers without a built-in translator): only when you click it, the trip description is sent to Google Translate, which opens in a new tab under Google's own privacy terms. Nothing is sent before the click.").
- `data-track="trip-translate-google"`.

## Tasks
- [x] T1 Pure URL builder · `server-admin/src/lib/browser-translate.ts` + `.test.ts` · tests `describe("googleTranslateUrl")`: exact URL for "Hello"/"en"; `zh` → `tl=zh-CN`; ro/fr/de/da/ru pass through; `zh-Hans`/`en-US` reduced to base first; encoding of `"`, `&`, `#`, `\n`, space (`%20`), `ț`/`ă`; round trip `searchParams.get("text") === input` with exactly 4 params.
- [x] T2 Strings and privacy · 7 `messages/*.json` (`translate.google`, `translate.googleTitle`, `privacy.translationGoogle`), `server-admin/src/app/(main)/privacy/page.tsx` (paragraph after the existing `t("translation")` one) · tests: parity and messages stay green; real translations.
- [x] T3 Fallback link · `server-admin/src/components/trips/translatable-text.tsx` (`useSyncExternalStore` device snapshot; `showGoogle = googleFallback && text.trim() !== "" && (device === "none" || (offer && status === "failed"))`; `<a target="_blank" rel="noopener noreferrer" title data-track>` with the `Languages` icon in place of the unavailable line; without the prop, unchanged; update the header comment), `server-admin/src/app/(main)/trips/[id]/page.tsx` (pass `googleFallback`) · proven by `pnpm check` (lint incl. React Compiler) and the browser checks.

## Verification
- `pnpm check`, then `pnpm build && pnpm e2e`.
- Browser (local production build, Playwright Chromium has no Translator API): trip page shows the link with `target="_blank"`, `rel="noopener noreferrer"`, `data-track`, `title`; href decodes to the full description; no hydration warning; ro → `tl=ro`, zh → `tl=zh-CN` with translated label; feed has no `trip-translate-google` link; SSR HTML has no `translate.google.com`; /privacy shows the paragraph in en and ro.

## Open questions
None.

## Run notes
- VERIFY: Playwright Chromium 159 exposes the Translator API (availability() hangs), so the fallback link never showed → verified with addInitScript deleting globalThis.Translator/LanguageDetector.
- REVIEW: approved; suggestion: /privacy wording said "browsers without a built-in translator" but the link also shows when the device translation fails → reworded in 7 locales.
