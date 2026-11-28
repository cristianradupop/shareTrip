# Trip chat and inbox (slice 2 of 4)

Source: user request 2026-11-28, slice 2 of the joiner dashboard + trip chat upgrade (slice 1: specs/joiner-dashboard-ui).

## Problem

Organizers and joiners have no way to talk inside TripTogether. A crew cannot coordinate flights and meetups, and someone interested in a trip cannot ask the organizer a question. The "Open trip chat" and "Ask organizer" buttons are disabled, and /organizer/messages is a placeholder.

## Behaviour

- Given a trip, its group chat exists implicitly (no setup step); the organizer and every current approved member (`trip_members`) can read the full history and post.
- Given a member who leaves or is removed, when they open that group chat or poll it, then they get 403/404 and it disappears from their inbox; a newly approved member sees the full history.
- Given a signed-in user who is not the organizer, when they ask the organizer about an active or full trip (any request status or none), then one DM conversation per (trip, joiner) is created or reused, and both sides can post in it.
- Given an organizer, when they start a DM with a user, then it is allowed only if that user has a join request (any status) or membership on that organizer's trip; otherwise 403.
- Given anyone else (not the organizer and not the DM's joiner), when they read or post to a DM, then 403/404.
- Given a message, when it is posted, then it is text only, trimmed, 1-2000 characters, cannot be edited or deleted, and the sender is taken from the session. Posting is rate-limited per user id (DB-stored).
- Given /joiner/messages or /organizer/messages, when it renders, then it shows the same split-pane inbox with all the user's conversations (group chats and DMs, both roles): left pane with cover thumbnail, trip title (and the other person for a DM), last message preview, timestamp and unread count, newest activity first; right pane with the trip header (destination, dates, participant count), a collapsible Crew Members drawer labelling Organizer vs Joiner (group chats), message bubbles with sender avatar, name and timestamp, and an input bar.
- Given an open conversation in a visible tab, when new messages arrive, then they appear within about 5 seconds (polling; no realtime service). Polling stops while the tab is hidden.
- Given unread messages, when the user opens the conversation, then it is marked read; the unread total shows as a badge on Messages in the joiner and organizer sidebars and on the joiner header chat icon, and the header icon links to the inbox.
- Given an approved trip card, when the user clicks "Open trip chat", then the inbox opens on that trip's group chat. Given a request row, when the user clicks "Ask organizer", then the inbox opens on that trip's DM with the organizer (created on first message).
- Given an account deletion, then its messages, conversations and read markers are deleted too (FK cascade).
- Given a new DM conversation, then one audit event records its creation (ids only, no message text); individual messages are not audited.
- /privacy lists the stored message data (content, sender, timestamps, read markers) and its retention (until the account is deleted).

## Out of scope

Realtime transport (websockets, Supabase Realtime, SSE); attachments; editing or deleting messages; notifications in the bell (slice 3); email; message search; moderation tools; chats for cancelled trips beyond read-only history (posting to a cancelled trip's chat is refused).

## Constraints

- ADR 0002: free tier, no workers: polling only. ADR 0003: migration 0005 must be additive and backward compatible; generate it with `pnpm db:generate`, never hand-edit `drizzle/`. ADR 0005: server-app owns tables and endpoints; every handler calls `requireApiUser` first; mutating ones also `checkSameOrigin` + `requireJson`; server-admin has no DB. ADR 0006: /privacy updated.
- Learnings: mock `@/db/client` in unit tests; run the new SQL against a real Postgres before gate 2 (decided: the human starts the local Postgres on :6543 from `server-app/.env.local` and the migration is applied there); no Date objects in raw sql; don't assert exact counts on fake state; a new rate limiter on the shared `rate_limit` table must be keyed by user id.
- Audit events never contain message content.
- Joiner zone owned by this developer (confirmed 2026-11-28); organizer messages placeholder is replaced.

## Open questions

None.
