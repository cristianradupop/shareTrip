# server-app

The backend of ShareTrip. It owns the database (Drizzle + Supabase Postgres), Better Auth, photo storage, migrations and a REST API under `/api`. It has no pages. The web UI is `server-admin`, which calls this module over HTTP.

## Run it

From the repo root (the root scripts delegate here):

```bash
cp server-app/.env.example server-app/.env.local   # fill it in; never commit it
pnpm db:migrate && pnpm db:setup-storage && pnpm db:seed-admin && pnpm db:seed-demo   # first time only
pnpm dev                                           # runs both apps; server-app is on http://localhost:3001
```

Only server-app: `pnpm --filter server-app dev`. Tests: `pnpm test:file server-app/src` (no DB; `@/db/client` is mocked).

## Environment variables

Names only; see `.env.example` for what each one is. Secrets live in `server-app/.env.local` and in the Vercel project of this module.

`DATABASE_URL`, `DIRECT_URL`, `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `SUPABASE_PHOTOS_BUCKET`, `SUPABASE_ID_BUCKET`, `IDENTITY_HASH_SECRET`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `ADMIN_EMAIL`, `ADMIN_USERNAME`, `ADMIN_PASSWORD` (the last three only for `pnpm db:seed-admin`).

`BETTER_AUTH_URL` is the origin of the UI (`server-admin`), not of this module: the browser talks to the UI, which proxies `/api/*` here, and Better Auth checks the request origin against it.

## Identity verification release

Steps, in order (ADR 0009).

1. Before the merge: set `IDENTITY_HASH_SECRET` (a long random string, never rotate it casually: it keys the document-number hashes) and optionally `SUPABASE_ID_BUCKET` (default `id-documents`) in the Vercel `server-app` project and in `.env.local`.
2. Before the merge, after review and with the human's OK: `pnpm db:migrate` (applies `0007`, additive) and `pnpm db:setup-storage` (creates the private ID bucket). The feed, trip and chat queries read the new table, so applying it before the deploy avoids the window in which they would fail; `migrate.yml` then finds nothing left to apply.
3. After the deploy, with the human's OK: `pnpm db:seed-verification`, which gives half of the non-admin accounts a verified demo document. Run it with `--dry-run` first (it only reports: `pnpm exec tsx --conditions=react-server --env-file=.env.local scripts/seed-verification.ts --dry-run` from `server-app/`; the first line says the mode). It skips users that already have a verification or removed theirs on purpose, so it can be repeated.
4. Test set: `server-app/demo-ids/{valid,expired,name-mismatch}.png` belong to the invented holder Maria Popescu (use that name on the account to try them). Regenerate them with `pnpm exec tsx scripts/generate-id-specimens.ts` and prove the OCR still reads them with `DATABASE_URL=x pnpm exec tsx --conditions=react-server scripts/ocr-specimens.ts` (both from `server-app/`; no database or `.env.local` needed). Specimens are rendered with Playwright Chromium (`pnpm exec playwright install chromium` once).

## Authorization

This module is public on the internet, so every handler checks the session itself: `requireApiUser(req)` (401 without a session) or `requireApiAdmin(req)` (401, or 403 for a non-admin), from `src/lib/api-auth.ts`. Ownership checks (for example "my trips") are done in the handler, using the session user id and never an id from the body. Errors are `{ "ok": false, "error": "<message>" }`.

Every mutating handler (POST, PATCH, DELETE) first runs `checkSameOrigin`: an `Origin` header that differs from the origin of `BETTER_AUTH_URL` gets 403 before anything is read (a missing `Origin` is allowed). JSON handlers (everything mutating except `/api/signup`, which is multipart, and DELETE) answer 415 unless `content-type` is `application/json`.

## Endpoints

Auth: public = no session needed, user = any signed-in account, admin = role `admin`. Without a valid session the user and admin endpoints return 401; admin endpoints return 403 for a `user` role.

| Method | Path | Auth | Body or query | Response |
|---|---|---|---|---|
| GET | `/` | public | none | `{ name: "server-app", status: "ok" }` |
| GET | `/api/health` | public | none | `{ status: "ok" }` |
| GET | `/api/health/db` | public | none | `{ status: "ok", db: "up" }`, or 503 `{ status: "degraded", db: "down" }` when `select 1` fails or takes over 3 s |
| GET, POST | `/api/auth/[...all]` | public (Better Auth decides) | Better Auth routes (sign-in, sign-out, get-session; its own sign-up path is disabled, use `/api/signup`); DB rate limited | Better Auth responses |
| GET | `/api/session` | public | none (reads the cookie) | `{ user: SessionUser \| null }`, `Cache-Control: private, no-store` |
| POST | `/api/signup` | public | multipart: `username`, `password`, `firstName`, `lastName`, `email`, `phone`, `address`, `birthDate`, `photo` (JPG/PNG, max 2 MB), optional `document` (JPG/PNG photo of an ID card or passport) | `{ ok: true }` and the session cookie, plus `verified: true` or `idError` (a code such as `unreadable`, `expired`, `name_mismatch`, `already_used`) when the document was not accepted: the account is created unverified; 400 invalid data or photo, or a birth date under 18 or over 120 years ago, 409 username or email taken, 429 with `Retry-After` after 10 attempts per IP per hour (every attempt counts) |
| POST | `/api/password/forgot` | public | JSON `email` | `{ ok: true }` for every well-formed email, known, unknown or over the per-IP / per-email limit (the mail is sent after the response, only for a known account); 400 invalid email, 403 foreign Origin, 415 not JSON |
| POST | `/api/password/check` | public | JSON `token` | `{ ok: true, valid: boolean }` (does not consume the token; a malformed token is `valid: false`); 403 foreign Origin, 415 not JSON |
| POST | `/api/password/reset` | public | JSON `token`, `newPassword`, `confirmPassword` | `{ ok: true }` (sets the password, revokes all sessions, logs `account.password_reset`); 400 invalid data or invalid/expired/used link, 403 foreign Origin, 415 not JSON, 500 failure |
| GET | `/api/feed` | public, optional session (a signed-in user's own trips are excluded) | query `city`, `country` (case-insensitive), `month` (`YYYY-MM`, trips whose date range overlaps it), `cursor` (newest first), `size` (10, 15, 20 or 50, default 10) | `{ trips: FeedTrip[], nextCursor: string \| null, now: string, total?: number }` (`total` = trips matching the filters, only on a filtered request without `cursor`); with a session each trip has `viewerState` (`join`, `requested`, `declined`, `joined`, `full`, `wrong_gender`); 400 on a bad `cursor`, `city`, `country` or `month` |
| GET | `/api/feed/since` | public, optional session (own trips excluded) | query `since` (ISO date, required), `city`, `country`, `month` (`YYYY-MM`) | `{ trips: FeedTrip[], now: string }`; 400 on a bad `since`, `city`, `country` or `month` |
| GET | `/api/feed/cities` | public, optional session (own trips excluded) | none | `{ cities: string[], places: { city: string, country: string }[] }` (distinct, sorted by city) |
| POST | `/api/analytics` | public, only with the `tt_consent` cookie granting analytics (ADR 0006) | JSON `{ visitorId, sessionId, events }`, 1 to 50 events (`pageview`, `leave`, `click`, `interaction`, `api`, `vital`), body at most 64 KB | 204 (also when consent is missing or denied, for bots and over the global daily cap: nothing stored); 400 invalid batch, 403 foreign origin, 413 body too large, 415 not JSON, 429 with `Retry-After` over 300 events per IP per minute |
| POST | `/api/contact` | public | JSON `{ name, email, topic, message, website? }` (`topic` = `general` \| `trips` \| `account` \| `feedback`; `website` is a honeypot) | 201 `{ ok: true }` (with `CONTACT_NOTIFY_EMAIL` and SMTP set, the message is also emailed there after the response, Reply-To = sender); 204 when the honeypot is filled (nothing stored); 400 first validation message, 403 foreign origin, 413 body over 16 KB, 415 not JSON, 429 with `Retry-After` over 5 messages per IP per hour |
| POST | `/api/trips` | user | multipart form: the trip fields (`destinationCity`, `destinationCountry`, `departureDate`, `returnDate`, `maxTravelers`, `gender`, `budgetEstimate`, `currency`, `transport`, `theme`), the optional accommodation keys (`accommodationType` = `hotel` \| `apartment` \| `guesthouse` \| `hostel` \| `camping` \| `own`, `accommodationStars` 1 to 5, `accommodationRoomType` = `single` \| `double` \| `shared`, `accommodationFacilities` as a repeated key, `accommodationLocation` max 200, `accommodationLink` http/https max 500; `own` keeps only the type) and a required `photo` file (JPG/PNG, max 2 MB); the organizer is the session user | `{ ok: true, id }`; 400 invalid data or missing/invalid photo |
| GET | `/api/trips/[id]` | public, optional session (own trips included) | none | `{ trip: FeedTrip, isOwner: boolean, participants?: TripParticipant[] }` (`trip.accommodation` `{ type, stars, roomType, facilities, location, link }` is set here only, not in feed lists; no email; `trip.organizerId` only for the profile link; with a session `trip.viewerState` is set and `participants` lists the approved members, organizer excluded, with public fields only: id, "First L." name, image, verified, travel styles; anonymous responses have no `participants` key), `Cache-Control: private, no-store`; 404 malformed id, unknown, cancelled or departed trip |
| PATCH | `/api/trips/[id]` | user (organizer of the trip only) | multipart form, same fields as `POST /api/trips`; `photo` optional (omitted keeps the current one, a new one replaces it); omitted accommodation keys clear the accommodation | `{ ok: true }`; 400 invalid data or `maxTravelers` below the joined count, 404 unknown or not your trip, 409 trip cancelled or already departed |
| POST | `/api/trips/[id]/request` | user | none | `{ ok: true, viewerState: "requested", joined }`; 400 own trip, 404 unknown trip, 409 cancelled, departed, already member or requested, full, or gender mismatch |
| DELETE | `/api/trips/[id]/request` | user | none | `{ ok: true, viewerState: "join", joined }` (withdraws the caller's pending request); 404 unknown trip, 409 no pending request or already decided |
| DELETE | `/api/trips/[id]/membership` | user | none | `{ ok: true, viewerState: "join", joined }` (the caller leaves); 404 unknown trip, 409 not a member or already departed |
| GET | `/api/organizer/trips/[id]/requests` | user, the trip's organizer only (admins get no exception) | query `pendingPage`, `pendingSize`, `membersPage`, `membersSize` | `{ pending: Person[], members: Person[], pendingMeta, membersMeta }` (name, image, age, gender only; each section paged with `PageMeta`), `Cache-Control: private, no-store`; 404 unknown trip or not yours |
| PATCH | `/api/organizer/trips/[id]/requests/[userId]` | user, the trip's organizer only | JSON `action`: `approve` or `decline` | `{ ok: true }`, approve also `autoDeclined` (other requests declined when the trip filled); 400 bad action, 404 unknown trip or not yours, 409 not pending, full, departed or gender mismatch |
| POST | `/api/profile/password` | user | JSON `currentPassword`, `newPassword`, `confirmPassword` | `{ ok: true }`; 400 invalid or wrong current password, 401 not signed in, 403 foreign Origin, 415 wrong content type, 429 rate limited, 500 failure |
| PATCH | `/api/profile` | user | JSON or multipart `firstName`, `lastName`, `phone`, `address`, `birthDate`, `gender`, `photo`, `bio` (max 500), `travelStyles` (list of fixed keys; multipart repeats the field, a single empty value clears it) | `{ ok: true }`, plus `verificationCleared: true` when a name change removed the identity verification; 400 invalid, or a changed birth date under 18 or over 120 years ago (an unchanged stored date is not age-checked) |
| GET | `/api/profile/verification` | user | none | `{ verification }` (document type, issuing country, expiry, verification date) or `null` |
| POST | `/api/profile/verification` | user | multipart `document` (JPG/PNG) | `{ ok: true, verification }`; 422 `{ error, idError }` when the document is rejected (also `already_used`), 400 no file, 429 rate limited, 500 failure |
| DELETE | `/api/profile/verification` | user | none | `{ ok: true }`; 404 no document |
| GET | `/api/profile/verification/image` | user | none | `{ url }`, a short-lived signed link to the caller's own private image; 404 no document |
| GET | `/api/organizer/trips` | user | query `limit` (1 to 50, preview, no paging), or `page`, `size` | `{ trips: OrganizerTrip[] }` (own trips only); without `limit` also `page`, `size`, `total`, `pages` |
| GET | `/api/joiner/trips` | user | query `list` = `trips` \| `requests` \| `suggested`; `page`, `size` (paged), or `limit` (1 to 50, preview); `when=upcoming` (trips preview) or `when=past` (paged trips; any other paged `when` is a 400 "Unknown filter") | `list=trips` covers the trips the caller organizes and the ones they joined, each with `role` (`"organizer"` \| `"member"`); paged: `{ trips: JoinerTrip[], page, size, total, pages }` or `{ requests: JoinerRequest[], page, size, total, pages }`; preview with `limit`: `{ trips }` (upcoming, `when=upcoming` required), `{ requests }` or `{ suggestedTrips }` (`limit` required), no paging fields; 400 "Unknown list" (also when `list` is missing), "Unknown filter", "Missing limit"; an invalid `limit` (0, negative, not a number) on `list=trips\|requests` falls back to the paged form, bounded by `size` |
| GET | `/api/joiner/trips/[id]` | user | none | `{ trip: JoinerTripDetail }` (`Cache-Control: private, no-store`) for a trip the caller has requested or joined; 404 "Trip not found" for a malformed id, an unknown trip or one the caller has no request or membership for |
| GET | `/api/organizer/stats` | user | none | `{ stats: OrganizerStats, nextTrip: OrganizerTrip | null }` (`nextTrip` = nearest upcoming, not cancelled trip; seats count the organizer; own trips only: `trips`, `participants`, `upcoming`, `pendingRequests`, plus `activeTrips`, `openTrips`, `seatsTaken`, `seatsTotal` over active/full trips that have not departed) |
| GET | `/api/organizer/requests` | user | `limit` 1-10 (default 3, else 400) | `{ requests: OrganizerPendingRequest[] }`: newest pending requests on own trips that are not cancelled or departed; `private, no-store` |
| GET | `/api/conversations` | user | none | `{ conversations, unreadTotal }`: the caller's group chats (organizer or approved member) and direct chats with last message and unread count, `Cache-Control: private, no-store` |
| GET | `/api/conversations/unread` | user | none | unread total of the caller and whether they ever sent a message, `no-store` |
| GET | `/api/conversations/direct` | user | query `tripId`, `joinerId` (organizers only, to name the joiner) | the caller's direct chat for the trip, if it exists; 400 an organizer without `joinerId`, 403 an organizer asking about someone else's trip or about a person with no request, membership or chat on theirs, 404 unknown trip |
| POST | `/api/conversations/direct` | user | JSON `tripId`, `joinerId` (organizer only), `body` (1 to 2000 chars) | starts a direct chat with its first message (the sender is the session user); 400 invalid, 403 not allowed (organizer: person has no request or membership), 404 unknown trip, 409 trip cancelled, 429 with `Retry-After` when posting too fast |
| GET | `/api/conversations/[id]` | user, participants only | none | `{ conversation }` detail (trip header, crew members for a group chat), `no-store`; 404 unknown or not a participant |
| GET | `/api/conversations/[id]/messages` | user, participants only | query `after` or `before` (ISO date, not both) | the newest page of messages, or those after or before the cursor, `no-store`; 400 bad cursor |
| POST | `/api/conversations/[id]/messages` | user, participants only | JSON `body` (text, trimmed, 1 to 2000 chars) | `{ conversationId, message }`; 400 invalid, 404 unknown or not a participant, 409 trip cancelled, 429 with `Retry-After` (rate limited per user id) |
| POST | `/api/conversations/[id]/read` | user, participants only | JSON (empty object) | marks the conversation read for the caller and answers the new unread counts |
| GET | `/api/admin/users` | admin | query `q` (max 100 chars), `sort` = `asc`/`desc` (first, then last name; other values ignored), `page`, `size` | `{ users: AdminUserRow[], page, size, total, pages }` |
| GET | `/api/admin/stats` | admin | none | `AdminStats` (users, trips, requests, members) |
| GET | `/api/admin/analytics` | admin | query `range` = `today` \| `7d` \| `30d` | `AnalyticsReport` (visitors, daily, top pages, referrers, devices, browsers, clicks, interactions, API latency p50/p95, Web Vitals p75), `Cache-Control: private, no-store`; 400 unknown range |
| GET | `/api/admin/trips` | admin | query `q` (max 100 chars, city or organizer name/email), `status` (`active`/`full`/`cancelled`), `sort` = `asc`/`desc` (city, then country; other values ignored), `page`, `size` | `{ trips: AdminTripRow[], page, size, total, pages }` |
| GET | `/api/admin/ratings` | admin | query `page`, `size` | `{ ratings: AdminRatingRow[], page, size, total, pages }` (newest first) |
| DELETE | `/api/admin/ratings/[id]` | admin | none | `{ ok: true }`; 404 unknown rating |
| GET | `/api/admin/contact-messages` | admin | query `page`, `size` | `{ messages: AdminContactMessage[], page, size, total, pages }` (newest first) |
| DELETE | `/api/admin/contact-messages/[id]` | admin | none | `{ ok: true }`; 404 unknown or malformed id |
| POST | `/api/trips/[id]/rating` | user | JSON `stars` (1-5), `comment` (optional) | 201 `{ ok: true, rating }`; 400 invalid, 403 own trip or not a member, 404 unknown or malformed trip id, 409 cancelled, not yet finished or already rated |
| GET | `/api/organizers/[id]` | public | query `page`, `size` | `organizer` (name, image, verified, `hasOrganized`, rating summary, `bio`, `travelStyles`, `stats`: `tripsOrganized`, `tripsJoined` (finished, not cancelled), `memberSince`) and one page of reviews (reviewer shown as "First L."); 404 unknown organizer |
| GET | `/api/admin/events` | admin | query `view` = `account` \| `activity` \| `audit`, `sort` = `asc`/`desc` (by subject label; other values ignored), `page`, `size` | `{ events: AuditEventRow[], page, size, total, pages }` (newest first without `sort`); 400 unknown view |
| POST | `/api/admin/users` | admin | JSON `username`, `email`, `firstName`, `lastName`, `phone`, `address`, `birthDate`, `role`, `password` | `{ ok: true }`; 400 invalid data (birth date under 18 or over 120 years ago included), 409 taken |
| PATCH | `/api/admin/users/[id]` | admin | JSON as above; `password` optional (empty keeps it) | `{ ok: true }`; 400 invalid, a changed birth date under 18 or over 120 years ago, or removing your own admin role, 404 unknown user, 409 taken |
| DELETE | `/api/admin/users/[id]` | admin | none | `{ ok: true }`; 400 when deleting yourself, 404 unknown user |
| POST | `/api/admin/users/[id]/ban` | admin | JSON `banned` (boolean), `reason` (optional) | `{ ok: true }`; 400 invalid or banning yourself, 404 unknown user; banning ends the user's sessions |

The response types (`FeedTrip`, `OrganizerTrip`, `OrganizerStats`, `AdminUserRow`, `SessionUser`, `ApiResult`) and the zod validators live in `src/shared/` and are exported as `server-app/shared`. That folder must stay DB-free and use only `zod` and relative imports, because `server-admin` type-checks it with its own `@/` alias.

## Layout

- `src/app/` route handlers only (`route.ts`), no pages.
- `src/db/` Drizzle client and schema (`schema/auth.ts` is generated by Better Auth tooling; `trips.ts` and `trip-members.ts` are ours). Migrations are in `drizzle/`.
- `src/data/` server-only query layer used by the handlers.
- `src/lib/` `auth.ts`, `api-auth.ts`, `storage.ts`, `user-service.ts` (no `server-only`, because the seed scripts use it), `validators.ts`.
- `src/test/` handler tests; `scripts/` seed and storage setup.

## Invariants

- `nextCookies()` stays last in the Better Auth plugins list, so `/api/signup` can set the session cookie.
- Rate limiting is stored in the database (in-memory does not work on serverless).
- `src/db/client.ts` uses the transaction pooler with `prepare: false` and `max_pipeline: 1`; removing either makes concurrent queries hang.
- The profile photo, gender and 18+ birth date requirements are enforced in the Better Auth `databaseHooks.user.create.before` hook, as a second defence behind the signup handler (Better Auth's public sign-up path is not allowlisted, so it returns 404).
- Migrations must be backward compatible (add first, remove in a later release), because deploy and migration start together.
