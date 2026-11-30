# Identity verification (optional ID / passport upload)

Source: request in chat, 2026-11-30

## Problem

Users (organizers and joiners) have no way to show they are who they say they are. We add an optional ID document upload (Romanian ID card or any passport) at sign-up and in Edit profile. The server reads the MRZ with OCR, checks the document is valid and not expired and that the name matches the account; verified users get a small "Verified user" check badge. Uploading stays optional: users without a document see nothing about verification.

## Behaviour

- Given the sign-up form, when it renders, then it shows an optional "ID card or passport" file field (JPG/PNG, max 2 MB after in-browser downscaling) with a consent line ("used only for verification, visible only to you").
- Given a sign-up with no document, when submitted, then the account is created exactly as today, unverified, and nothing about verification is shown for it anywhere.
- Given a sign-up with a document whose MRZ (passport TD3 any country; Romanian CI old 2-line, CEI TD1) parses with valid check digits, type passport/ID, expiry >= today, and the name matches, when submitted, then the account is created verified.
- Given a sign-up with a document that is expired, unreadable, fails check digits, or has a different name, when submitted, then the account is still created, unverified and without a stored document, and the user sees the specific error message (expired / unreadable / name mismatch / already used) with a hint that they can upload another document later from Edit profile. (Changed 2026-11-30 by the human: a failed document never blocks sign-up.)
- Name match: ignore diacritics, case and word order; the account last name and at least one first name must each match an MRZ name word, allowing about 1 wrong character per word. "Pop Cristian" matches MRZ `POP<<CRISTIAN<RADU`; "Ion Ionescu" does not.
- Given a document number already used by another account (salted hash comparison), when uploaded, then it is rejected with "this document is already used by another account". The plain document number and the CNP are never stored.
- Given a verified user, then their document image is stored in a new private bucket and only they can view it, in My profile, through a short-lived signed URL from an authenticated handler. No one else (including admin) gets the image.
- Stored per verified user: document type, issuing country, expiry date, MRZ name, document-number hash, private image path, verified-at.
- Given Edit profile, when a user uploads a new document that passes, then it replaces the old one (old image deleted after commit); when it fails, then the old document and badge stay and only the error is shown.
- Given Edit profile, when a verified user clicks "Remove document", then the image is deleted, verification is cleared and an audit event is logged.
- Given a verified user who changes first/last name, when the new name no longer matches the stored MRZ name, then verification is cleared and a warning is shown; a typo fix or swapped order keeps it.
- Badge ("check icon + Verified user", small) shows only while the user is verified and expiry >= today (computed on read), in: feed trip card and trip page (organizer), organizer's join-requests dialog (requester), trip member lists, next to names in chat, My profile (organizer and joiner zones), admin user list (status, type, expiry; no image).
- Every verification change (verified, replaced, removed, cleared by name change) records an `audit_events` row in the same transaction, without document numbers or images.
- /privacy gets a section on ID document processing, who can see it and how to delete it.
- Seed: an idempotent `pnpm db:seed-verification` script marks half of all existing non-admin accounts (deterministic split, ordered by creation) as verified with generated synthetic documents; the other half stays without a document.
- Demo documents are simple synthetic images (generic card/passport page, a small but clearly visible SPECIMEN mark (not a large watermark; it must stay noticeable and must not cover the MRZ), invented numbers, MRZ with correct check digits, future expiry), never copies of real document designs. The repo also gets a test set for the live demo: one valid, one expired, one with a different name.

## Out of scope

- Forgery or liveness detection, face matching (the badge means "readable, consistent, not expired, name matches", not KYC).
- PDF uploads, documents without an MRZ, non-Romanian ID cards.
- Admin viewing images or revoking verification.

## Constraints

- Free hosting only (ADR 0002): OCR runs server-side in server-app with tesseract.js, no external OCR API, no workers. Watch Vercel Hobby duration and 4.5 MB body limit (photo + document at sign-up).
- ADR 0005: OCR, storage and DB in server-app; UI in server-admin. ADR 0007 for any new list.
- Learnings: checkSameOrigin + requireMultipart on upload handlers; backfills/seeds as idempotent scripts, not migrations; run new SQL against real Postgres; never log caught errors that may carry document data; migrations backward compatible (add columns only).
- Better Auth schema change generated, not hand-edited (ADR 0003); `db:migrate` and the seed touch live data, run only with the human's OK.

## Open questions

- Seeding real (non-demo) accounts as verified with synthetic SPECIMEN documents carrying their names was chosen by the human; those users get a badge they did not earn. Owner: human (accepted). Admin accounts are excluded.
