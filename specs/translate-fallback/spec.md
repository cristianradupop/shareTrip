# Google Translate fallback for trip descriptions

Source: colleague feedback 2026-12-08 ("Traducerea descrierilor") and tester feedback 2026-12-06 #10. PR 4 of 4, after #103, #104, #105.

## Problem

Trip descriptions are user text and stay in the language they were written in. The on-device "Translate" button (`TranslatableText`, browser Translator API) works only in desktop Chrome; on phones, Safari and Firefox nothing is offered, so a reader in another language is stuck. On the trip page, readers whose browser can't translate get a "Translate with Google" link that opens the description in Google Translate, in the language picked in the app.

## Behaviour

- Given the trip page /trips/[id] in a browser without the Translator API, when the page has loaded, then under the description a small link "Translate with Google" is shown.
- The link opens `https://translate.google.com/?sl=auto&tl=<ui base language>&op=translate&text=<description, URL-encoded>` in a new tab with `rel="noopener noreferrer"`; `<ui base language>` is the app's current locale (`zh` → `zh-CN`, others as is: en, ro, fr, de, da, ru).
- Given the on-device translator exists but fails for this text ("Translation unavailable" today), then the Google link is shown in place of that message.
- Given the on-device translator works (desktop Chrome), then nothing changes: the existing Translate button and auto-translation behave as today, and no Google link is shown.
- The server render and the first client render show no link (no hydration mismatch); it appears after mount, once the browser's capabilities are known.
- Feed cards are unchanged: no Google link there.
- The link has `data-track="trip-translate-google"` and a tooltip/`title` saying the text is sent to Google Translate; nothing is sent anywhere until the user clicks.
- /privacy says, in all 7 locales, that the "Translate with Google" link sends the description to Google Translate, only when clicked.
- New strings in all 7 locale files.

## Out of scope

- Server-side or automatic translation, any API key, translating other fields, feed cards.

## Constraints

- Free hosting: no server work, no new dependency, no API key (ADR 0002).
- ADR 0010: strings in 7 locales; ADR 0006 / CLAUDE.md: a new outbound data flow is listed on /privacy.
- The URL builder is a pure function with unit tests (encoding of quotes, `&`, `#`, newlines, diacritics; locale mapping).
- `TranslatableText` is shared by the feed card and the trip page: the Google link is opt-in through a prop, so the feed stays unchanged.

## Open questions

None.
