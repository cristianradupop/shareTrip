# Translate trip descriptions in the browser

Source: human, 2026-12-02 ("descrierile la trips nu sunt sync cu limba aleasă"); decisions taken with the planner's recommended options (human asked for a faster process; reviewed at gate 1).

## Problem

Trip descriptions (`theme`) are written by organizers in their own language, so a visitor who picked another UI language sees, for example, Romanian text in an English page. They are user data and are never translated server-side (ADR 0010: cost, privacy).

## Behaviour

- Given the feed card on `/` or the trip page `/trips/[id]`, in a browser with the built-in `LanguageDetector` and `Translator` APIs (desktop Chrome), when the description's detected language (top result, confidence ≥ 0.5) differs from the picked UI language and the pair's availability is "available", "downloadable" or "downloading", then a "Translate" button appears under the description after the page has loaded (SSR always renders the original, no hydration mismatch).
- When clicked, the button shows "Downloading language… N%" while a model downloads (the click is the user gesture), then "Translating…", then the translated text with a small note "Translated by your browser" and a "Show original" button that toggles back; "Translate" again reuses the result without a new call.
- Line breaks in the description survive the translation (trip page uses `whitespace-pre-line`); the feed card keeps its 2-line clamp.
- If detection is uncertain, the language matches the UI, the pair is "unavailable", or the APIs are missing (Safari, Firefox, mobile, Playwright's Chromium), then no button appears and the original stays.
- If translation fails after the click, then the original stays, a short inline "Translation unavailable" appears and the button is hidden for that description.
- Each description has its own button; nothing is stored (no cookie, no storage).
- The feed card's button sits above the card's stretched link (clicking it does not open the trip).
- Every button has a `data-track` (`trip-translate`, `trip-show-original`); no new analytics field.
- `/privacy` gets one line in all 7 languages: translation runs on the device in Chrome, TripTogether sends nothing, Chrome may download a language model from Google.
- New UI strings exist in all 7 message files (parity test).

## Follow-up (human, 2026-12-02): automatic translation on language pick

- Given a picked UI language and a description in another language, when the browser already has the model for that pair ("available"), then the description renders translated automatically after load (no click; no user gesture is needed when nothing downloads), with the note "Translated by your browser" and "Show original". The Translate button stays for pairs that still need a download ("downloadable"/"downloading"), because a download needs a click.
- Given the browser's language detector model is not downloaded yet ("downloadable"/"downloading"), then a Translate button still appears; the click downloads the detector, detects the language and translates; if the description turns out to be in the UI language, the button disappears and the original stays.
- One translator per language pair is reused for the whole page.

## Out of scope (both parts)

Admin trips table (moderation keeps the original); page metadata / og description (stays original); chat messages and reviews; server-side or third-party translation; a fallback link to an online translator; remembering an "always translate" preference.

## Constraints

- ADR 0010 and the CLAUDE.md "Languages" rules; learnings: data-track on every button, client state keeps keys not translated text, SSR renders the same as the first client render.
- No TS types ship for the APIs: declare a narrow ambient interface; feature-detect on `globalThis`.
- server-admin vitest runs in `node` with `*.test.ts` only: logic goes in pure helpers with injected API objects; the component is checked manually in desktop Chrome.
- e2e uses Chromium without the APIs and DB-free paths only, so e2e cannot exercise the button.

## Open questions

None.
