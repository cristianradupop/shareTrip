# Home navbar, About and Contact

Source: human brief, 2026-12-02 (home page connects to the traveler workspace; richer About; real Contact form). Decisions taken with the recommended options (fast process), approved at gate 1.

## Problem

The landing page does not lead signed-in users back to their workspace, About is thin, and Contact is a wide, mostly empty banner with no way to send a message.

## Behaviour

- Home navbar, center pill: Home, About (#about), Contact (#contact) for everyone. Dashboard and My Trips are only in the user dropdown. Hero "Join a trip": signed in → `/#trips`; signed out → `/login?next=/#trips` (changed 2026-12-02).
- Top right: LanguageSwitcher and ThemeToggle stay. When logged in, the avatar + name pill opens a dropdown menu with Dashboard (`/joiner`), My Trips, My Requests, Messages, My Profile, Settings (all under `/joiner/...`) and Logout at the bottom; the standalone Logout button is removed from the home header. Admins also get Admin. At 360px the pill shows the avatar only and still fits (main-nav 360px learning).
- About (#about): the intro and the 3 steps stay; below them a 4-card "Why TripTogether" grid (Verified travelers & organizers; Upfront trip budgets; Direct group messaging; Request-to-join control) and a 4-item FAQ accordion (joining flow; no flight/hotel booking — companion matching and planning; identity verification in Profile → Verified user badge; organizer ratings — joiners rate once the trip has started).
- (Redesigned 2026-12-02: warm sand background and terracotta accents through the `.warm` class, friendlier copy, email, phone and FAQ rows with icons, Facebook and Instagram buttons; charcoal footer with contact info and Explore = Home, About, Contact. Details live in `server-admin/src/lib/contact-info.ts`.)
- Contact (#contact): two columns on md+ (stacked on mobile). Left: "Course project · Proof of concept" badge, heading + subtitle, Copy email button (`contact@triptogether.example`, shows "Copied!" with a check for 2 s), "Jump to FAQ ↑" link. Right: a form card with Name, Email, Topic (General question, Trips & join requests, Account & verification, Feedback), Message, and Send with loading and "Message sent!" states; field errors are translated.
- `POST /api/contact` (public): same-origin check, JSON only, zod (name 1–80, email, topic enum, message 10–2000), a hidden honeypot field (filled → 204, nothing stored), max 5 messages per IP per hour (shared `rate_limit` table, key `contact:<ip-hash>`), stores the message in a new `contact_messages` table (id, name, email, topic, message, created_at); rows older than 12 months are pruned opportunistically on insert. Not shown in the app (read in the Supabase dashboard); no audit event (not an account or trip change).
- `/privacy` describes the contact form data (what, why, 12 months, Supabase).
- All new strings exist in the 7 message files (parity test); every new button, link and select has a `data-track`; client state keeps keys, not translated text.

## Out of scope

An admin inbox for contact messages; email notifications; changes to the joiner workspace pages; organizer-zone links in the dropdown.

## Constraints

- Migration only via `pnpm db:generate`, additive (new table) so it is backward compatible (ADR 0003); applied by `migrate.yml` on merge.
- Public mutating handler: `checkSameOrigin`, `requireJson`, zod, rate limit before insert (learnings: same-origin on every mutating handler; raw IPs are never stored, see ADR 0006 / `pruneAnalytics`).
- `server-app/src/shared` gets only the zod schema/types (DB-free, ADR 0005).
- main-nav 360px learning; data-track learning; ICU `#` learning.
- REVIEW round 1: missing contact-limit unit test (blocker), insert/prune in Promise.all, no body cap, honeypot after zod, topic labels, pill data-track → fixed in one round. Round 2: the 429 fix stored translated text in state → store raw, translate at render.
