# 0009 Identity verification by reading the document

Status: accepted 2026-11-30 · Source: specs/identity-verification

## Context

Trips are organized and joined by strangers, so a "verified" badge adds trust. A paid identity provider is out (hosting must stay free), and the app must not keep personal document data it does not need.

## Decision

- A user uploads a photo of a Romanian ID card or a passport. The server reads only the machine-readable zone (MRZ) with Tesseract (`tesseract.js`, language data committed in `server-app/ocr/`), in the bottom 40% of the image, and accepts it only when every ICAO 9303 check digit holds.
- The document must not be expired and its name must match the account name (`checkIdDocument`). Failures return a code, never the OCR text.
- Stored: type, format, country, expiry, MRZ names, a keyed HMAC of the document number (`IDENTITY_HASH_SECRET`, unique, so one document cannot verify two accounts) and the image path. The number itself is never stored.
- The image lives in a private bucket (`SUPABASE_ID_BUCKET`), is read only through a 60 second signed URL and is deleted on removal or replacement.
- Verifying, replacing, removing and an admin clearing it are audited (`account.id_*`); attempts are rate limited.
- Demo data: `scripts/seed-verification.ts` verifies half of the accounts with generated specimens; `demo-ids/` holds a test set. Specimens use an invented design with a SPECIMEN label, not a real document layout.

## Consequences

- Not a legal identity check: a photo of someone else's document passes if the name matches. Fine for a course demo.
- OCR runs in a serverless function (up to 60 s, cold starts) and depends on image quality; the specimens were tuned until the OCR read them exactly.
- Losing `IDENTITY_HASH_SECRET` breaks duplicate detection for existing rows.
- The privacy page lists the new data and its retention.
