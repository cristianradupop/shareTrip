import { beforeEach, describe, expect, it, vi } from "vitest";

// Writes done by the chat data layer. Own db fake (like requests.test.ts): every select resolves to ROW (a union of
// the columns any lookup could read), inserts are recorded per table, and the insert into `conversations` can be
// made to fail with a unique violation.
// Assumed signatures (server-app/src/data/chat.ts):
//   startDirect(tripId, joinerId, actor: { id, name, role: "user" }, body): Promise<{ conversationId, message }>
//   postMessage(conversationId, senderId, body): Promise<ChatMessage>   (a group chat is the one whose id equals its trip id)
const TRIP = "3f2b8c1e-5d4a-4e6f-9a7b-0c1d2e3f4a5b";
const JOINER = "joiner-1";
const ROW = {
  id: "conv-existing",
  tripId: TRIP,
  joinerId: JOINER,
  name: "Jo Joiner",
  destinationCity: "Lisbon",
  destinationCountry: "Portugal",
  organizerId: "org-1",
  createdAt: new Date("2026-11-28T10:00:00.000Z"),
};
const q = vi.hoisted(() => ({
  inserts: [] as { table: unknown; values: unknown }[],
  failConversationInsert: false,
  conversations: undefined as unknown,
}));

vi.mock("server-only", () => ({}));
vi.mock("@/db/client", () => {
  const chain = (rows: () => unknown[], onValues?: (v: unknown) => void, fail?: () => unknown): unknown => {
    const p: unknown = new Proxy(function () {}, {
      get(_t, prop) {
        if (prop === "then") {
          return (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => {
            const err = fail?.();
            return (err ? Promise.reject(err) : Promise.resolve(rows())).then(res, rej);
          };
        }
        if (prop === "values") return (v: unknown) => (onValues?.(v), p);
        return () => p;
      },
      apply: () => p,
    });
    return p;
  };
  const tx = {
    select: () => chain(() => [ROW]),
    update: () => chain(() => []),
    delete: () => chain(() => []),
    insert: (table: unknown) =>
      chain(
        () => [{ ...ROW, id: "conv-new", conversationId: "conv-new", createdAt: new Date("2026-11-28T11:00:00.000Z") }],
        (values) => q.inserts.push({ table, values }),
        () => (q.failConversationInsert && table === q.conversations ? { code: "23505" } : null),
      ),
  };
  return { db: { ...tx, transaction: async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx) } };
});

const { auditEvents, conversations, messages } = await import("@/db/schema");
const { postMessage, startDirect } = await import("./chat");

const ACTOR = { id: JOINER, name: "Jo Joiner", role: "user" as const };
const into = (table: unknown) => q.inserts.filter((i) => i.table === table).map((i) => i.values as Record<string, unknown>);

beforeEach(() => {
  q.inserts.length = 0;
  q.failConversationInsert = false;
  q.conversations = conversations;
});

describe("startDirect", () => {
  it("creates the conversation, stores the message and records trip.chat_started with ids only", async () => {
    await startDirect(TRIP, JOINER, ACTOR, "Is there room for a bike?");
    expect(into(conversations)[0]).toMatchObject({ tripId: TRIP, joinerId: JOINER });
    expect(into(messages)[0]).toMatchObject({ senderId: JOINER, body: "Is there room for a bike?" });
    const ev = into(auditEvents);
    expect(ev.length).toBeGreaterThan(0);
    expect(ev[0]).toMatchObject({
      action: "trip.chat_started",
      category: "trip",
      actorId: JOINER,
      actorRole: "user",
      subjectType: "trip",
      subjectId: TRIP,
      relatedId: JOINER,
    });
    expect(ev[0]).not.toHaveProperty("body");
    expect(JSON.stringify(ev[0])).not.toContain("bike");
  });

  it("reuses the existing DM on a unique violation, without a second audit event", async () => {
    q.failConversationInsert = true;
    const res = await startDirect(TRIP, JOINER, ACTOR, "second try");
    expect(into(auditEvents)).toHaveLength(0);
    expect(res).toMatchObject({ conversationId: "conv-existing" });
    expect(into(messages)[0]).toMatchObject({ senderId: JOINER, body: "second try" });
  });
});

describe("verified badge flags", () => {
  const withVerified = (v: unknown) => {
    (ROW as Record<string, unknown>).verified = v;
  };
  beforeEach(() => withVerified(undefined));

  it.each([[true], [false]])("a posted message carries senderVerified=%s from the sender row", async (v) => {
    withVerified(v);
    const msg = await postMessage(TRIP, "org-1", "hi");
    expect(msg.senderVerified).toBe(v);
  });

  it("senderVerified is false (not undefined) when the row has no flag", async () => {
    expect((await postMessage(TRIP, "org-1", "hi")).senderVerified).toBe(false);
  });

  it("a direct-chat first message carries senderVerified too", async () => {
    withVerified(true);
    expect((await startDirect(TRIP, JOINER, ACTOR, "hello")).message.senderVerified).toBe(true);
  });
});

describe("postMessage", () => {
  it("upserts the group conversation with id = trip id, then stores the message from the sender", async () => {
    await postMessage(TRIP, "org-1", "Meet at gate 4");
    expect(into(conversations)[0]).toMatchObject({ id: TRIP, tripId: TRIP });
    expect(into(conversations)[0].joinerId ?? null).toBeNull();
    expect(into(messages)[0]).toMatchObject({ senderId: "org-1", body: "Meet at gate 4" });
    expect(into(messages)[0].conversationId).toBe(TRIP);
  });

  it("does not record an audit event for a message", async () => {
    await postMessage(TRIP, "org-1", "hello");
    expect(into(auditEvents)).toHaveLength(0);
  });
});
