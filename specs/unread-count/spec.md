# Cheap unread-message count (load test optimization 3)

Source: specs/load-test-72k/report.md §5-§9 (2026-11-29).

## Problem

`countUnread` (`server-app/src/data/chat.ts`, behind `GET /api/conversations/unread`) starts from a Seq Scan of every message (~113k on the load DB, 64-68 ms per call), joins conversations and trips and only then filters to the caller's visible conversations. It runs in the layout of every signed-in page (joiner and organizer badges), again on the `/joiner` dashboard for the quick guide, and inside every mark-read; under load it is the dominant query (92 sightings in 90 s, up to 209 ms) and holds the 3-connection pool, which kept `/joiner` p95 at 2.2 s in report §9. Its `hasSent` part searches `messages` by `sender_id`, which has no index.

## Behaviour

- Given any user, when `countUnread` runs, then `unreadTotal` and `hasSent` are identical to today: messages from others, newer than the user's `last_read_at` (or all when there is no read marker), in the user's visible conversations: group chats (conversation id = trip id) of trips they organize or are a member of, DMs where they are the joiner, and DMs on trips they organize. Chats of cancelled trips still count; the count stays exact (no cap).
- Given the load DB, when `countUnread` runs under `EXPLAIN (ANALYZE, BUFFERS)` for a heavy load user, then there is no Seq Scan on `messages`; it starts from the caller's conversations and uses `messages_conversation_created_idx`, taking a few ms instead of ~65 ms. Only if it is still above ~10 ms may the count be capped (a measured fallback, decided after EXPLAIN).
- Given `hasSent`, then a new index on `messages(sender_id)` (additive migration) makes it an index lookup, with the same result.
- Given a `/joiner` page view, then the unread endpoint is called once per request: a React `cache()` wrapper in server-admin is shared by the joiner layout and the dashboard (the organizer layout uses it too). No API contract changes.
- Given `POST /api/conversations/[id]/read`, then it keeps returning `{ unreadTotal, hasSent }` (now cheap).
- Given `listInbox`, then it is unchanged; its per-conversation unread total is used as an extra equivalence check.

## Out of scope

A stored/denormalized unread counter; caching across requests; excluding cancelled-trip chats; capping the count (unless EXPLAIN requires it, as above); listInbox/inbox size; photos; city list cache.

## Constraints

- ADR 0003: the migration only adds an index, generated with `pnpm db:generate` (never hand-edited); agents may apply it to the local `tripshare` and `tripshare_load` only (human, 2026-11-29); live gets it from `migrate.yml` on merge. ADR 0005: server-admin keeps no DB; dedupe happens in server-admin through `cache()` around `apiGet`.
- Learnings: mocked db never runs SQL → verify on real Postgres (old-vs-new comparison on `tripshare_load` and `tripshare`, plus listInbox's unread total); correlated subqueries wrapped in an outer sql``; no Date in raw sql; sample the DB under load before judging page targets.
- Success: SQL is the gate (no Seq Scan on `messages`, a few ms in EXPLAIN, `countUnread` no longer first in `load-db-sample.ts` under load). k6 `SCENARIOS=joiner` on a freshly regenerated `tripshare_load` records `/joiner` p95; < 1 s is a goal, not a gate. Results appended to `specs/load-test-72k/report.md`.

## Open questions

None.
