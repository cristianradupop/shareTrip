import "server-only";
import { and, asc, count, desc, eq, gt, inArray, isNotNull, isNull, lt, ne, or, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { conversationReads, conversations, messages, tripMembers, tripRequests, trips, user } from "@/db/schema";
import { verifiedExpr } from "@/data/identity";
import { isUniqueViolation } from "@/lib/api-auth";
import { buildEvent, recordEvent, tripSubject, type Actor } from "@/lib/audit";
import type { ConversationAccess, DirectStartContext } from "@/lib/chat-rules";
import {
  CHAT_PAGE_SIZE,
  type ChatMessage,
  type ChatPerson,
  type ConversationDetail,
  type ConversationHeader,
  type ConversationKind,
  type ConversationSummary,
  type DirectLookupResponse,
  type InboxResponse,
  type MessagesResponse,
  type UnreadResponse,
} from "@/shared/chat";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Runner = Pick<Tx, "select" | "insert">;

const personName = sql<string>`${user.firstName} || ' ' || left(${user.lastName}, 1) || '.'`;

const memberOf = (userId: string) =>
  sql<boolean>`exists (select 1 from ${tripMembers} where ${tripMembers.tripId} = ${trips.id} and ${tripMembers.userId} = ${userId})`;

// What every conversation header needs from the trip. participants = approved members + the organizer.
const tripColumns = {
  tripId: trips.id,
  organizerId: trips.organizerId,
  destinationCity: trips.destinationCity,
  destinationCountry: trips.destinationCountry,
  departureDate: trips.departureDate,
  returnDate: trips.returnDate,
  photoUrl: trips.photoUrl,
  tripStatus: trips.status,
  tripCreatedAt: trips.createdAt,
  participants: sql<number>`(select count(*) from ${tripMembers} where ${tripMembers.tripId} = ${trips.id}) + 1`.mapWith(Number),
};
type TripRow = {
  tripId: string;
  organizerId: string;
  destinationCity: string;
  destinationCountry: string;
  departureDate: string;
  returnDate: string | null;
  photoUrl: string | null;
  tripStatus: "active" | "full" | "cancelled";
  tripCreatedAt: Date;
  participants: number;
};

type PersonInfo = { name: string; image: string | null; verified: boolean };

async function loadPeople(ids: string[]): Promise<Map<string, PersonInfo>> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return new Map();
  const rows = await db.select({ id: user.id, name: personName, image: user.image, verified: verifiedExpr(user.id) }).from(user).where(inArray(user.id, unique));
  return new Map(rows.map((r) => [r.id, { name: r.name, image: r.image, verified: r.verified }]));
}

const person = (people: Map<string, PersonInfo>, userId: string, role: ChatPerson["role"]): ChatPerson => {
  const p = people.get(userId);
  return { userId, name: p?.name ?? "", image: p?.image ?? null, verified: p?.verified ?? false, role };
};

function toHeader(t: TripRow, kind: ConversationKind, counterpart: ChatPerson | null): ConversationHeader {
  return {
    tripId: t.tripId,
    destinationCity: t.destinationCity,
    destinationCountry: t.destinationCountry,
    departureDate: t.departureDate,
    returnDate: t.returnDate,
    photoUrl: t.photoUrl,
    tripStatus: t.tripStatus,
    participants: t.participants,
    kind,
    counterpart,
    canPost: t.tripStatus !== "cancelled",
  };
}

/** A conversation id is either a stored conversation or, for a group chat that has no row yet, a trip id. */
async function resolveConversation(id: string): Promise<{ tripId: string; joinerId: string | null } | null> {
  const [conv] = await db
    .select({ tripId: conversations.tripId, joinerId: conversations.joinerId })
    .from(conversations)
    .where(eq(conversations.id, id))
    .limit(1);
  if (conv) return conv;
  const [trip] = await db.select({ id: trips.id }).from(trips).where(eq(trips.id, id)).limit(1);
  return trip ? { tripId: trip.id, joinerId: null } : null;
}

async function loadTripRow(tripId: string): Promise<TripRow | null> {
  const [row] = await db.select(tripColumns).from(trips).where(eq(trips.id, tripId)).limit(1);
  return row ?? null;
}

/** Everything the access rules need about one conversation and one user. Null when it does not exist. */
export async function loadConversationAccess(id: string, userId: string): Promise<ConversationAccess | null> {
  const conv = await resolveConversation(id);
  if (!conv) return null;
  const [row] = await db
    .select({ organizerId: trips.organizerId, tripStatus: trips.status, isMember: memberOf(userId) })
    .from(trips)
    .where(eq(trips.id, conv.tripId))
    .limit(1);
  if (!row) return null;
  return { kind: conv.joinerId === null ? "group" : "direct", joinerId: conv.joinerId, ...row };
}

/** What the rules need to decide whether a DM may start. Null when the trip does not exist. */
export async function loadDirectStart(tripId: string, joinerId: string | undefined): Promise<DirectStartContext | null> {
  const [row] = await db
    .select({
      organizerId: trips.organizerId,
      status: trips.status,
      targetHasLink:
        joinerId === undefined
          ? sql<boolean>`false`
          : sql<boolean>`(exists (select 1 from ${tripMembers} where ${tripMembers.tripId} = ${trips.id} and ${tripMembers.userId} = ${joinerId})
            or exists (select 1 from ${tripRequests} where ${tripRequests.tripId} = ${trips.id} and ${tripRequests.userId} = ${joinerId}))`,
    })
    .from(trips)
    .where(eq(trips.id, tripId))
    .limit(1);
  return row ?? null;
}

/**
 * The DM between a trip's organizer and one joiner, if it exists. `viewerId` decides the counterpart in the
 * header (default: the joiner, who sees the organizer).
 */
export async function findDirect(tripId: string, joinerId: string, viewerId: string = joinerId): Promise<DirectLookupResponse | null> {
  const trip = await loadTripRow(tripId);
  if (!trip) return null;
  const [conv] = await db
    .select({ id: conversations.id })
    .from(conversations)
    .where(and(eq(conversations.tripId, tripId), eq(conversations.joinerId, joinerId)))
    .limit(1);
  const people = await loadPeople([trip.organizerId, joinerId]);
  const counterpart =
    viewerId === trip.organizerId ? person(people, joinerId, "joiner") : person(people, trip.organizerId, "organizer");
  return { conversationId: conv?.id ?? null, header: toHeader(trip, "direct", counterpart) };
}

/** Unread messages (from others, newer than the caller's read marker) per conversation id. */
async function unreadByConversation(userId: string, ids: string[]): Promise<Map<string, number>> {
  if (ids.length === 0) return new Map();
  const rows = await db
    .select({ conversationId: messages.conversationId, unread: count() })
    .from(messages)
    .leftJoin(
      conversationReads,
      and(eq(conversationReads.conversationId, messages.conversationId), eq(conversationReads.userId, userId)),
    )
    .where(
      and(
        inArray(messages.conversationId, ids),
        ne(messages.senderId, userId),
        or(isNull(conversationReads.lastReadAt), gt(messages.createdAt, conversationReads.lastReadAt)),
      ),
    )
    .groupBy(messages.conversationId);
  return new Map(rows.map((r) => [r.conversationId, r.unread]));
}

export async function listInbox(userId: string): Promise<InboxResponse> {
  const [groups, dms] = await Promise.all([
    db
      .select(tripColumns)
      .from(trips)
      .where(or(eq(trips.organizerId, userId), memberOf(userId))),
    db
      .select({ id: conversations.id, joinerId: conversations.joinerId, createdAt: conversations.createdAt, ...tripColumns })
      .from(conversations)
      .innerJoin(trips, eq(trips.id, conversations.tripId))
      .where(and(isNotNull(conversations.joinerId), or(eq(conversations.joinerId, userId), eq(trips.organizerId, userId)))),
  ]);
  const ids = [...groups.map((g) => g.tripId), ...dms.map((d) => d.id)];
  if (ids.length === 0) return { conversations: [], unreadTotal: 0 };

  const [lastRows, unread, people] = await Promise.all([
    db
      .selectDistinctOn([messages.conversationId], {
        conversationId: messages.conversationId,
        body: messages.body,
        senderName: personName,
        createdAt: messages.createdAt,
      })
      .from(messages)
      .innerJoin(user, eq(user.id, messages.senderId))
      .where(inArray(messages.conversationId, ids))
      .orderBy(messages.conversationId, desc(messages.createdAt), desc(messages.id)),
    unreadByConversation(userId, ids),
    loadPeople([...groups.map((g) => g.organizerId), ...dms.flatMap((d) => (d.joinerId ? [d.organizerId, d.joinerId] : []))]),
  ]);
  const last = new Map(lastRows.map((r) => [r.conversationId, r]));

  const summarize = (
    id: string,
    t: TripRow,
    kind: ConversationKind,
    counterpart: ChatPerson | null,
    createdAt: Date,
  ): ConversationSummary => {
    const l = last.get(id);
    return {
      ...toHeader(t, kind, counterpart),
      id,
      lastMessage: l ? { body: l.body, senderName: l.senderName, createdAt: l.createdAt.toISOString() } : null,
      lastActivityAt: (l?.createdAt ?? createdAt).toISOString(),
      unread: unread.get(id) ?? 0,
    };
  };

  const summaries = [
    ...groups.map((g) => summarize(g.tripId, g, "group", null, g.tripCreatedAt)),
    ...dms.map((d) => {
      const other = d.organizerId === userId ? person(people, d.joinerId ?? "", "joiner") : person(people, d.organizerId, "organizer");
      return summarize(d.id, d, "direct", other, d.createdAt);
    }),
  ].sort((a, b) => b.lastActivityAt.localeCompare(a.lastActivityAt));

  return { conversations: summaries, unreadTotal: summaries.reduce((n, s) => n + s.unread, 0) };
}

/** Unread messages across every conversation the user can read, and whether they ever posted. */
export async function countUnread(userId: string): Promise<UnreadResponse> {
  // UNION (not UNION ALL) so a conversation reachable two ways counts once. The lateral count probes the
  // (conversation_id, created_at) index per conversation; coalesce keeps the read marker an index condition.
  const [unread, [sent]] = await Promise.all([
    db.execute<{ n: string | number }>(sql`
      with visible as (
        select ${conversations.id} as id from ${conversations}
          join ${trips} on ${trips.id} = ${conversations.tripId}
          where ${trips.organizerId} = ${userId}
        union
        select ${conversations.id} as id from ${conversations}
          where ${conversations.joinerId} = ${userId}
        union
        select ${conversations.id} as id from ${conversations}
          join ${tripMembers} on ${tripMembers.tripId} = ${conversations.tripId}
          where ${tripMembers.userId} = ${userId} and ${conversations.joinerId} is null
      )
      select coalesce(sum(x.n), 0) as n from visible v
      left join ${conversationReads}
        on ${conversationReads.conversationId} = v.id and ${conversationReads.userId} = ${userId}
      cross join lateral (
        select count(*) as n from ${messages}
          where ${messages.conversationId} = v.id
            and ${messages.createdAt} > coalesce(${conversationReads.lastReadAt}, '-infinity'::timestamp)
            and ${messages.senderId} <> ${userId}
      ) x`),
    db.select({ id: messages.id }).from(messages).where(eq(messages.senderId, userId)).limit(1),
  ]);
  return { unreadTotal: Number(unread[0]?.n ?? 0), hasSent: sent !== undefined };
}

export async function getConversationDetail(id: string, userId: string): Promise<ConversationDetail | null> {
  const conv = await resolveConversation(id);
  if (!conv) return null;
  const trip = await loadTripRow(conv.tripId);
  if (!trip) return null;

  const memberRows =
    conv.joinerId === null
      ? await db.select({ userId: tripMembers.userId }).from(tripMembers).where(eq(tripMembers.tripId, trip.tripId)).orderBy(asc(tripMembers.joinedAt))
      : [{ userId: conv.joinerId }];
  const people = await loadPeople([trip.organizerId, ...memberRows.map((m) => m.userId)]);
  const crew = [
    person(people, trip.organizerId, "organizer"),
    ...memberRows.map((m) => person(people, m.userId, "joiner")),
  ];
  const kind: ConversationKind = conv.joinerId === null ? "group" : "direct";
  const counterpart = kind === "group" ? null : crew.find((c) => c.userId !== userId) ?? null;
  return { ...toHeader(trip, kind, counterpart), id, crew };
}

/**
 * One page of messages, oldest first. Without a cursor, or with `before`, it is the newest page ending there;
 * with `after` it is the oldest page starting there. The cursors only go through drizzle operators (no Date in raw sql).
 */
export async function listMessages(
  id: string,
  cursor: { after?: Date; before?: Date } = {},
): Promise<MessagesResponse> {
  const forward = cursor.after !== undefined;
  const rows = await db
    .select({
      id: messages.id,
      conversationId: messages.conversationId,
      senderId: messages.senderId,
      senderName: personName,
      senderImage: user.image,
      senderVerified: verifiedExpr(user.id),
      body: messages.body,
      createdAt: messages.createdAt,
    })
    .from(messages)
    .innerJoin(user, eq(user.id, messages.senderId))
    .where(
      and(
        eq(messages.conversationId, id),
        cursor.after ? gt(messages.createdAt, cursor.after) : undefined,
        cursor.before ? lt(messages.createdAt, cursor.before) : undefined,
      ),
    )
    .orderBy(...(forward ? [asc(messages.createdAt), asc(messages.id)] : [desc(messages.createdAt), desc(messages.id)]))
    .limit(CHAT_PAGE_SIZE + 1);
  const hasMore = rows.length > CHAT_PAGE_SIZE;
  const page = rows.slice(0, CHAT_PAGE_SIZE);
  if (!forward) page.reverse();
  return { messages: page.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })), hasMore };
}

async function insertMessage(runner: Runner, conversationId: string, senderId: string, body: string): Promise<ChatMessage> {
  const [row] = await runner.insert(messages).values({ conversationId, senderId, body }).returning({ id: messages.id, createdAt: messages.createdAt });
  const [sender] = await runner.select({ name: personName, image: user.image, verified: verifiedExpr(user.id) }).from(user).where(eq(user.id, senderId)).limit(1);
  return {
    id: row.id,
    conversationId,
    senderId,
    senderName: sender?.name ?? "",
    senderImage: sender?.image ?? null,
    senderVerified: sender?.verified ?? false,
    body,
    createdAt: row.createdAt.toISOString(),
  };
}

/**
 * Stores a message. A group chat has the trip's id and its row is created here on first use; the insert does
 * nothing when the row (group or DM) already exists. The caller has already checked access.
 */
export async function postMessage(id: string, senderId: string, body: string): Promise<ChatMessage> {
  await db.insert(conversations).values({ id, tripId: id }).onConflictDoNothing();
  return insertMessage(db, id, senderId, body);
}

/**
 * Creates the DM of a trip with one joiner and stores its first message, with the audit event (ids only, no text),
 * in one transaction. If the DM already exists (unique violation, the transaction rolls back), the message goes
 * into the existing one and nothing is audited.
 */
export async function startDirect(
  tripId: string,
  joinerId: string,
  actor: Actor,
  body: string,
): Promise<{ conversationId: string; message: ChatMessage }> {
  try {
    return await db.transaction(async (tx) => {
      const [conv] = await tx.insert(conversations).values({ tripId, joinerId }).returning({ id: conversations.id });
      const message = await insertMessage(tx, conv.id, actor.id, body);
      const [trip] = await tx
        .select({ destinationCity: trips.destinationCity, destinationCountry: trips.destinationCountry })
        .from(trips)
        .where(eq(trips.id, tripId))
        .limit(1);
      if (!trip) throw new Error("audit: trip not found");
      const [joiner] = await tx.select({ name: user.name }).from(user).where(eq(user.id, joinerId)).limit(1);
      await recordEvent(
        tx,
        buildEvent("trip.chat_started", actor, tripSubject({ ...trip, id: tripId }), { related: { id: joinerId, label: joiner?.name ?? "" } }),
      );
      return { conversationId: conv.id, message };
    });
  } catch (e) {
    if (!isUniqueViolation(e)) throw e;
  }
  const [existing] = await db
    .select({ id: conversations.id })
    .from(conversations)
    .where(and(eq(conversations.tripId, tripId), eq(conversations.joinerId, joinerId)))
    .limit(1);
  if (!existing) throw new Error("chat: direct conversation not found after a unique violation");
  return { conversationId: existing.id, message: await insertMessage(db, existing.id, actor.id, body) };
}

/**
 * Moves the caller's read marker to the newest message, then returns the fresh unread figures. The timestamp is
 * taken inside Postgres: a JS Date would cut the microseconds and leave that message unread forever.
 */
export async function markRead(id: string, userId: string): Promise<UnreadResponse> {
  const [any] = await db.select({ id: messages.id }).from(messages).where(eq(messages.conversationId, id)).limit(1);
  if (any) {
    const newest = sql<Date>`(select max(${messages.createdAt}) from ${messages} where ${messages.conversationId} = ${id})`;
    await db
      .insert(conversationReads)
      .values({ conversationId: id, userId, lastReadAt: newest })
      .onConflictDoUpdate({
        target: [conversationReads.conversationId, conversationReads.userId],
        set: { lastReadAt: newest },
      });
  }
  return countUnread(userId);
}
