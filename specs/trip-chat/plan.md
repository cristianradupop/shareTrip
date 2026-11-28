# Plan: Trip chat and inbox (slice 2 of 4)

Spec: [spec.md](spec.md) · Status: approved 2026-11-28

## Approach
I propose three new tables in `server-app/src/db/schema/chat.ts`, exported from the schema index and created by migration 0005 (generated, additive):
- `conversations`: `id`, `trip_id` FK cascade, `joiner_id` text FK cascade, null for a group chat, `created_at`.
- `messages`: `id`, `conversation_id` FK cascade, `sender_id` FK cascade, `body`, `created_at`.
- `conversation_reads`: PK (`conversation_id`, `user_id`), `last_read_at`.

A group chat's id is the trip id. The group row is inserted lazily with `onConflictDoNothing()` on the first post or mark-read, so it "exists implicitly" with no trip-creation hook and no backfill. Access is worked out per request in one query (organizer, member, DM joiner) and judged by pure rules. Unread = messages from others newer than the caller's `last_read_at`. Two pages, `/joiner/messages` and `/organizer/messages`, share one client inbox component. Polling (5 s for the open conversation, 15 s for the list) runs only while the tab is visible.

## Options considered
- A) Group id = trip id plus a plain unique (trip_id, joiner_id). Chosen: nulls stay distinct, so DMs are unique and the group is unique by its PK; no partial index, no backfill. Risk: a non-obvious invariant, so I document it in the schema comment and test it.
- B) A `kind` enum with partial unique indexes and group rows created at trip creation. It needs edits in `POST /api/trips`, a backfill script and `onConflict ... where` targets. Rejected as bigger.
- C) A `last_message_at` column kept on every post. Rejected: it adds an extra update per post, and correlated subqueries on `messages(conversation_id, created_at)` are enough at PoC scale.
- Poll cursor: the client asks for messages after (newest seen − 10 s) and dedupes by id. A strict `>` cursor misses rows: `now()` is the transaction start time, so a message committed later can carry an earlier stamp than one already seen.

## Risks and assumptions
- ADR 0002: polling only, no realtime. ADR 0003: 0005 is additive (3 new tables), made with `pnpm db:generate`; nothing hand-edited in `drizzle/`. ADR 0005: tables and handlers live in server-app; every handler calls `requireApiUser` first, mutating ones also `checkSameOrigin` and `requireJson`; server-admin reads through `apiGet`/`clientFetch`. ADR 0006: `/privacy` gets the message data.
- ADR 0006 side effect: `clientFetch` times every call. Five-second polling would send about 720 `api` events per hour per tab and could burn the global analytics budget (10000 per day, `ANALYTICS_GLOBAL_DAILY_MAX`). Plan: a new `clientFetch` option `track?: boolean` (default true), with `track: false` only on poll GETs. CLAUDE.md is updated to say so.
- Learnings applied:
  - Mock `@/db/client` and `@/lib/auth` in every new test, and mock `@/data/chat` in the handler tests.
  - Real-Postgres run before gate 2: the functions below go through tsx `--eval` against the local Postgres.
  - No Date in raw `sql`: the `after`/`before` cursors only go through `gt`/`lt` operators.
  - No exact counts on `state.inserts`; assert the table and payload instead.
  - The rate limiter is keyed by user id (`chat|<userId>`), and its idle rows are pruned by `pruneAnalytics` as before.
  - Not applicable: backfill scripts (none needed, by option A) and the feed-reducer rule.
- Assumptions:
  - Non-participants get 404 "Conversation not found" on `[id]` routes (no existence leak).
  - DM-start refusals get 403, as the spec says.
  - Posting to a cancelled trip gets 409 (read-only).
  - Rate limit: 429 with `Retry-After`.
  - An existing DM stays open to both people even after the joiner withdraws or leaves.
  - A newly approved member sees all earlier messages as unread (the badge caps at 9+).
  - The first page is the newest 100 messages, with older pages via `before`.
- Coupling:
  - The audit action needs `AUDIT_ACTIONS`, a label in the exhaustive `server-admin/src/lib/audit-format.ts` plus its test, and the category list in `server-app/src/lib/audit.test.ts`.
  - The new `JoinerShell` and `OrganizerShell` props mean both layouts change.
  - The CLAUDE.md "Rules for shared files" line about chats/messages needs updating, and so does the `server-app/README.md` endpoint table.
- Shared identifiers. All of these must keep these exact names, because testers and coders may run in parallel.
  - Shared constants and schemas, in `server-app/src/shared/chat.ts`, re-exported from `shared/index.ts`, zod only:
    - `CHAT_MESSAGE_MAX=2000`, `CHAT_POLL_MS=5000`, `INBOX_POLL_MS=15000`, `CHAT_PAGE_SIZE=100`
    - `chatMessageInputSchema = z.object({ body: z.string().trim().min(1).max(2000) })`
    - `directStartSchema = z.object({ tripId: z.uuid(), joinerId: z.string().min(1).optional(), body })`
  - Shared types:
    - `ConversationKind = "group"|"direct"`
    - `ChatPerson = { userId, name, image: string|null, role: "organizer"|"joiner" }`
    - `ConversationHeader = { tripId, destinationCity, destinationCountry, departureDate, returnDate: string|null, photoUrl: string|null, tripStatus: "active"|"full"|"cancelled", participants: number, kind, counterpart: ChatPerson|null, canPost: boolean }`
    - `ConversationSummary = ConversationHeader & { id, lastMessage: { body, senderName, createdAt }|null, lastActivityAt: string, unread: number }`
    - `ConversationDetail = ConversationHeader & { id, crew: ChatPerson[] }`
    - `ChatMessage = { id, conversationId, senderId, senderName, senderImage: string|null, body, createdAt: string }`
  - Response shapes:
    - `InboxResponse = { conversations, unreadTotal }`
    - `UnreadResponse = { unreadTotal }`
    - `MessagesResponse = { messages, hasMore }`
    - `DirectLookupResponse = { conversationId: string|null, header }`
    - `PostMessageResponse = { conversationId, message }`
  - Endpoints:
    - `GET /api/conversations` gives `InboxResponse`; `GET /api/conversations/unread` gives `UnreadResponse`.
    - `GET /api/conversations/direct?tripId&joinerId` gives `DirectLookupResponse`; `POST /api/conversations/direct` takes `{tripId, joinerId?, body}` and gives `PostMessageResponse`, creating the DM on its first message.
    - `GET /api/conversations/[id]` gives `{conversation: ConversationDetail}`.
    - `GET /api/conversations/[id]/messages?after=|before=` gives `MessagesResponse`; `POST` on the same path takes `{body}` and gives `PostMessageResponse`.
    - `POST /api/conversations/[id]/read` takes `{}` and gives `UnreadResponse`.
    - All GETs send `Cache-Control: private, no-store`.
  - Audit action `"trip.chat_started"`, label "Chat started": subject is the trip, `related` is the joiner {id, name}, actor role is `"user"`, and no message text.
  - Inbox URLs:
    - `?c=<conversationId>`; a group chat uses `?c=<tripId>`.
    - Joiner DM draft: `?trip=<tripId>`.
    - Organizer DM draft: `?trip=<tripId>&with=<userId>`.

### Signatures fixed by the tests (accepted 2026-11-28)
- `loadConversationAccess(id, userId)` → `{kind, organizerId, joinerId, isMember, tripStatus} | null`; `loadDirectStart(tripId, joinerId)` → `{organizerId, status, targetHasLink} | null`; `findDirect(tripId, joinerId)` → `DirectLookupResponse`.
- `startDirect(tripId, joinerId, actor, body)`, `postMessage(id, senderId, body)`, `markRead(id, userId)` → `{unreadTotal, hasSent}`; `listMessages(id, {after?: Date, before?: Date})`.
- `consumeChatAttempt(userId, now?)` → `{allowed:true} | {allowed:false, retryAfterSeconds}`.
- `inboxHref(base, {c?, trip?, with?})`. A group chat is the conversation whose id equals its trip id.

## Tasks
- [x] T1 Schema, migration, shared contract, audit action
  - Files:
    - `server-app/src/db/schema/chat.ts` (new), `schema/index.ts`, the generated `server-app/drizzle/0005_*`
    - `server-app/src/shared/chat.ts` (new), `shared/index.ts`, `shared/audit.ts`
    - `server-admin/src/lib/audit-format.ts` and its test, `server-app/src/lib/audit.test.ts`
  - Indexes: `conversations_trip_joiner_idx` (unique), `conversations_joiner_idx`, `messages_conversation_created_idx`, `conversation_reads_user_idx`.
  - Tests:
    - `trip.chat_started` maps to category "trip" and to the label "Chat started".
    - `chatMessageInputSchema` trims, and rejects empty, whitespace-only and 2001-character bodies.
  - Done when: `pnpm db:generate` produces 0005 with 3 CREATE TABLEs and no ALTER/DROP on existing tables, and `pnpm typecheck` passes.
- [x] T2 Pure rules and rate limiter
  - Files: `server-app/src/lib/chat-rules.ts`, `server-app/src/lib/chat-limit.ts` and their tests.
  - API:
    - `canReadConversation(ctx, userId)`, where ctx = `{ kind, organizerId, joinerId, isMember, tripStatus }`
    - `canPostConversation(ctx, userId): RuleResult`, reusing the type from `join-rules`
    - `checkCanStartDirect({ organizerId, status, targetHasLink }, callerId, joinerId?)`, returning `{ok:true, joinerId}` or an error
    - `consumeChatAttempt(userId, now?)`, with `CHAT_LIMIT_MAX=20` per `CHAT_LIMIT_WINDOW_SECONDS=60`; upsert pattern of `analytics-limit.ts`
  - Tests:
    - An ex-member is denied the group chat.
    - A third party is denied a DM.
    - A cancelled trip gives 409 on post.
    - A joiner starting a DM on a cancelled trip gets 409.
    - An organizer starting a DM without a request or membership gets 403.
    - The organizer cannot DM themselves.
    - A joiner who passes a foreign joinerId gets 403.
    - The limiter key is `chat|<id>`, and it refuses over the max.
  - Done when: `pnpm test:file server-app/src/lib/chat-rules.test.ts` and `pnpm test:file server-app/src/lib/chat-limit.test.ts` pass.
- [x] T3 Data layer `server-app/src/data/chat.ts` (server-only)
  - Functions: `loadConversationAccess`, `loadDirectStart`, `listInbox`, `countUnread`, `getConversationDetail`, `listMessages(id, {after?, before?})`, `postMessage`, `startDirect` (one transaction: insert conversation, message and audit; on a unique violation, reuse the existing DM with no audit), `markRead` (upsert to the newest message's `created_at`), `findDirect`.
  - Tests in `server-app/src/data/chat.test.ts`:
    - `startDirect` records `trip.chat_started` with `relatedId` = joiner and no body field.
    - A group post upserts the conversation with id = tripId.
  - Done when: the tests pass.
- [x] T4 Handlers under `server-app/src/app/api/conversations/**`
  - Tests in `server-app/src/test/api/chat.test.ts` (mock `@/data/chat` and `@/lib/chat-limit`):
    - Status codes: 401 without a session; 403 cross-origin; 415 for a body that is not JSON; 404 for a non-uuid id or a non-participant; 409 on a cancelled trip; 429 with `Retry-After` when rate-limited; 400 for a bad body.
    - `senderId` comes from the session.
    - The `no-store` header is set.
    - The data layer gets the right user and conversation ids, and the response shapes are the ones named above.
  - Done when: `pnpm test:file server-app/src/test/api/chat.test.ts` passes.
- [x] T5 server-admin client logic
  - Files: `server-admin/src/lib/chat.ts` (`mergeMessages`, `pollAfter`, `inboxHref`, `formatChatTime`), `server-admin/src/lib/use-visible-interval.ts`, and `server-admin/src/lib/client-api.ts` (the `track` option).
  - Tests in `server-admin/src/lib/chat.test.ts`:
    - `mergeMessages` dedupes by id and sorts by (createdAt, id).
    - `pollAfter` returns the newest message minus 10 s, or null when empty.
    - `inboxHref` builds the URLs listed above.
  - Done when: the tests pass.
- [x] T6 Inbox UI and pages
  - Files: `server-admin/src/components/chat/{inbox,conversation-list,conversation-pane,crew-drawer,message-bubble}.tsx`, `server-admin/src/app/(joiner)/joiner/messages/page.tsx` (new), `server-admin/src/app/(organizer)/organizer/messages/page.tsx` (replaces `ComingSoon`).
  - Done when:
    - The split pane matches the spec.
    - The draft DM sends via POST `/direct`, then `router.replace` to `?c=`.
    - Opening a conversation calls `/read` and then `router.refresh()` when unread was > 0.
    - Polling pauses while the tab is hidden.
    - The input enforces the 2000-character limit.
- [x] T7 Badges and entry points
  - Files:
    - The joiner and organizer `layout.tsx` (`apiGet<UnreadResponse>("/api/conversations/unread").catch(()=>0)`)
    - `joiner-nav.tsx`: a Messages item with a badge, and the header icon becomes a Link to `/joiner/messages`
    - `organizer-nav.tsx`: new prop `unreadMessages`
    - `joiner-trip-card.tsx` and `joiner-request-card.tsx`
    - `server-admin/src/components/trips/trip-requests-dialog.tsx`: a "Message" link per pending request and per member
  - Done when: the badges use `badgeLabel`, and the buttons are enabled and link to the inbox URLs above.
- [x] T8 Docs
  - Files: `server-admin/src/app/(main)/privacy/page.tsx` (message content, sender, timestamps, read markers; kept until the account is deleted), `server-app/README.md` endpoint table, and the CLAUDE.md lines on the chat tables and `track:false`.
  - Done when: they are updated.

- [x] T9 Quick guide chat step (human decision 2026-11-28)
  - `UnreadResponse` becomes `{ unreadTotal, hasSent }`, where `hasSent` is true when the caller has posted at least one message (any conversation). Data: `countUnread` returns both, or a new `hasSentMessage(userId)` in `server-app/src/data/chat.ts`.
  - `server-admin/src/lib/joiner.ts`: `quickGuideState` takes `hasChatted` and marks the "chat" step done from it; `visible` becomes `!dismissed && !(profileComplete && hasRequested && hasChatted)`. Update the existing tests in `joiner.test.ts` (the "chat is always false" case changes).
  - `server-admin/src/app/(joiner)/joiner/page.tsx` reads `/api/conversations/unread` (`.catch` → false) and passes `hasChatted`; step 3 links to `/joiner/messages`.
  - Tests: `quickGuideState` chat step follows `hasChatted`; guide hides when all three are done; handler test asserts `hasSent` in the unread response.
  - Done when: `pnpm test:file server-admin/src/lib/joiner.test.ts` and `pnpm test:file server-app/src/test/api/chat.test.ts` pass.

## Verification
- `pnpm check`, then `pnpm build && pnpm e2e`.
- Real Postgres. Needs the human to start local Postgres and give an OK before `db:migrate`:
  - Run `pnpm db:migrate` against the local DB.
  - From `server-app/`, run `pnpm exec tsx --conditions=react-server --env-file=.env.local --eval '(async()=>{...})()'`.
  - Call `startDirect`, `postMessage` (group and DM), `listMessages` with `after: new Date(...)` and with `before`, `listInbox`, `countUnread`, `markRead`, `consumeChatAttempt` and `loadConversationAccess`, using two seeded users.
- Run `pnpm dev` with the two users in two browsers, as organizer `alex` and a demo joiner:
  - Ask the organizer, which creates the DM; the organizer sees the unread badge.
  - The reply appears within about 5 s, and stops updating while the tab is hidden.
  - The group chat shows the Crew drawer with Organizer and Joiner labels.
  - A member who left gets 404 and the chat leaves their inbox.
  - 21 quick posts give 429.
  - Check desktop and 375 px.
  - Afterwards, delete the chat rows you created and the `chat|<id>` rate_limit keys.

## Open questions
- Resolved 2026-11-28 (human): 20 messages per minute per user; poll GETs use `track:false`; the guide's chat step is done once the user has sent a message (T9).

Unverified: whether the shadcn `Collapsible`/`Sheet` exist in `server-admin/src/components/ui` (fallback: `<details>`), and the local Postgres version (option A needs nothing newer than PG 12).

## Run notes
- PLAN: local Postgres 18 listens on :5432, not :6543 as the spec assumed → human points `server-app/.env.local` at `localhost:5432/tripshare`.
- IMPLEMENT T3: queries to exercise on real Postgres before gate 2 (coder list): loadConversationAccess; loadDirectStart (incl. joinerId undefined → sql`false`); findDirect (+ optional viewerId 3rd arg for organizer callers); listInbox (group trips with participants count, DMs, selectDistinctOn last message, unread by conversation); countUnread + hasSent; getConversationDetail; listMessages after/before with undefined in and(), limit 101/hasMore; postMessage group upsert on first post and with a DM id (expect no FK error); startDirect real unique violation → rollback → reuse, audit relatedId; markRead upsert from max(created_at), unread drops to 0 with microsecond timestamps.
- REVIEW: APPROVE with warnings: organizer GET /direct leaked an unlinked user's name/avatar; README status codes wrong → fixed in one round (403 unless linked or DM exists, 400 for organizer without joinerId, README corrected), plus markRead on any message from others and removal of unused hasApprovedTrip.
- VERIFY: the local `postgres` DB on :5432 belongs to another project (tables enrollments, profiles, trips…); migration failed on `trips` and rolled back → switched the setup script to a separate `tripshare` database.
- VERIFY: local tripshare DB had TimeZone Europe/Bucharest (Supabase is UTC; timestamps are without tz) → `alter database tripshare set timezone to 'UTC'`. Real-SQL run: 26/26 pass. Two-user browser run: all pass; `ana` login hit the sign-in rate limit (429) after many local logins.
- VERIFY: `pnpm start` failed with EADDRINUSE: earlier background servers stopped with TaskStop left orphaned `next` child processes on :3000/:3001 (Windows) → killed by port with `taskkill //T //F`.
- VERIFY: chat cover thumbnails render broken locally because seed-demo uses Unsplash photoUrls that next.config remotePatterns reject → not a chat bug; slice 4 (covers).
