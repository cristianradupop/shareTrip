import { beforeEach, describe, expect, it, vi } from "vitest";
import { reset, send, get, state, userSession } from "../helpers";

// @/data/chat and @/lib/chat-limit are mocked; the pure rules (@/lib/chat-rules) run for real.
// Assumed data-layer signatures (server-app/src/data/chat.ts, the plan leaves them open):
//   loadConversationAccess(conversationId, userId): Promise<{ kind, organizerId, joinerId, isMember, tripStatus } | null>   (null = no such conversation/trip -> 404)
//   loadDirectStart(tripId, joinerId): Promise<{ organizerId, status, targetHasLink } | null>                                 (null = no such trip -> 404)
//   findDirect(tripId, joinerId): Promise<DirectLookupResponse | null>
//   listInbox(userId): Promise<InboxResponse>        countUnread(userId): Promise<{ unreadTotal, hasSent }>
//   getConversationDetail(conversationId, userId): Promise<ConversationDetail | null>
//   listMessages(conversationId, { after?: Date, before?: Date }): Promise<MessagesResponse>
//   postMessage(conversationId, senderId, body): Promise<ChatMessage>
//   startDirect(tripId, joinerId, actor, body): Promise<{ conversationId, message }>
//   markRead(conversationId, userId): Promise<{ unreadTotal, hasSent }>
// chat-limit: consumeChatAttempt(userId) -> { allowed: true } | { allowed: false, retryAfterSeconds }
const chat = vi.hoisted(() => ({
  loadConversationAccess: vi.fn(),
  loadDirectStart: vi.fn(),
  findDirect: vi.fn(),
  listInbox: vi.fn(),
  countUnread: vi.fn(),
  getConversationDetail: vi.fn(),
  listMessages: vi.fn(),
  postMessage: vi.fn(),
  startDirect: vi.fn(),
  markRead: vi.fn(),
}));
const limit = vi.hoisted(() => ({ consumeChatAttempt: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("@/db/client", async () => (await import("../helpers")).dbModule());
vi.mock("@/lib/auth", async () => (await import("../helpers")).authModule());
vi.mock("@/data/chat", () => chat);
vi.mock("@/lib/chat-limit", () => limit);

const inbox = await import("../../app/api/conversations/route");
const unread = await import("../../app/api/conversations/unread/route");
const direct = await import("../../app/api/conversations/direct/route");
const detail = await import("../../app/api/conversations/[id]/route");
const msgs = await import("../../app/api/conversations/[id]/messages/route");
const read = await import("../../app/api/conversations/[id]/read/route");

type Handler = (req: Request, c?: unknown) => Promise<Response>;
const CONV = "3f2b8c1e-5d4a-4e6f-9a7b-0c1d2e3f4a5b";
const TRIP = "7a1d2c3e-5d4a-4e6f-9a7b-0c1d2e3f4a5c";
const APP = "https://app.example";
const idCtx = (id: string) => ({ params: Promise.resolve({ id }) });

const dmAccess = (over: object = {}) => ({ kind: "direct", organizerId: "org-1", joinerId: "u-1", isMember: false, tripStatus: "active", ...over });
const groupAccess = (over: object = {}) => ({ kind: "group", organizerId: "org-1", joinerId: null, isMember: true, tripStatus: "active", ...over });
const message = { id: "m-1", conversationId: CONV, senderId: "u-1", senderName: "Una", senderImage: null, body: "hello", createdAt: "2026-11-28T10:00:00.000Z" };
const header = { tripId: TRIP, destinationCity: "Lisbon", destinationCountry: "Portugal", departureDate: "2027-03-05", returnDate: null, photoUrl: null, tripStatus: "active", participants: 3, kind: "direct", counterpart: null, canPost: true };

const withHeaders = (r: Request, headers: Record<string, string>) => {
  for (const [k, v] of Object.entries(headers)) r.headers.set(k, v);
  return r;
};
const signIn = (id = "u-1") => {
  state.session = userSession(id);
};
const writes = () => {
  for (const n of ["postMessage", "startDirect", "markRead"] as const) expect(chat[n]).not.toHaveBeenCalled();
};

const getInbox = () => (inbox.GET as Handler)(get("/api/conversations"));
const getUnread = () => (unread.GET as Handler)(get("/api/conversations/unread"));
const getDetail = (id = CONV) => (detail.GET as Handler)(get(`/api/conversations/${id}`), idCtx(id));
const getMsgs = (qs = "", id = CONV) => (msgs.GET as Handler)(get(`/api/conversations/${id}/messages${qs}`), idCtx(id));
const postMsg = (body: unknown = { body: "hello" }, headers: Record<string, string> = {}, id = CONV) =>
  (msgs.POST as Handler)(withHeaders(send("POST", `/api/conversations/${id}/messages`, body), headers), idCtx(id));
const postRead = (headers: Record<string, string> = {}, id = CONV) =>
  (read.POST as Handler)(withHeaders(send("POST", `/api/conversations/${id}/read`, {}), headers), idCtx(id));
const getDirect = (qs: string) => (direct.GET as Handler)(get(`/api/conversations/direct${qs}`));
const postDirect = (body: unknown, headers: Record<string, string> = {}) =>
  (direct.POST as Handler)(withHeaders(send("POST", "/api/conversations/direct", body), headers));

beforeEach(() => {
  reset();
  vi.stubEnv("BETTER_AUTH_URL", `${APP}/x`);
  for (const fn of [...Object.values(chat), ...Object.values(limit)]) fn.mockReset();
  chat.loadConversationAccess.mockResolvedValue(dmAccess());
  chat.loadDirectStart.mockResolvedValue({ organizerId: "org-1", status: "active", targetHasLink: false });
  chat.findDirect.mockResolvedValue({ conversationId: CONV, header });
  chat.listInbox.mockResolvedValue({ conversations: [], unreadTotal: 0 });
  chat.countUnread.mockResolvedValue({ unreadTotal: 4, hasSent: true });
  chat.getConversationDetail.mockResolvedValue({ ...header, id: CONV, crew: [] });
  chat.listMessages.mockResolvedValue({ messages: [message], hasMore: false });
  chat.postMessage.mockResolvedValue(message);
  chat.startDirect.mockResolvedValue({ conversationId: CONV, message });
  chat.markRead.mockResolvedValue({ unreadTotal: 0, hasSent: true });
  limit.consumeChatAttempt.mockResolvedValue({ allowed: true });
  signIn();
});

describe("GET /api/conversations", () => {
  it("returns the inbox of the session user with no-store", async () => {
    const res = await getInbox();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(await res.json()).toEqual({ conversations: [], unreadTotal: 0 });
    expect(chat.listInbox).toHaveBeenCalledWith("u-1");
  });
  it("401 without a session", async () => {
    state.session = null;
    expect((await getInbox()).status).toBe(401);
    expect(chat.listInbox).not.toHaveBeenCalled();
  });
});

describe("GET /api/conversations/unread", () => {
  it("returns { unreadTotal, hasSent } for the session user with no-store", async () => {
    const res = await getUnread();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(await res.json()).toEqual({ unreadTotal: 4, hasSent: true });
    expect(chat.countUnread).toHaveBeenCalledWith("u-1");
  });
  it("reports hasSent false for a user who never posted", async () => {
    chat.countUnread.mockResolvedValue({ unreadTotal: 0, hasSent: false });
    expect(await (await getUnread()).json()).toEqual({ unreadTotal: 0, hasSent: false });
  });
  it("401 without a session", async () => {
    state.session = null;
    expect((await getUnread()).status).toBe(401);
  });
});

describe("GET /api/conversations/[id]", () => {
  it("returns { conversation } for a participant", async () => {
    const res = await getDetail();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(await res.json()).toEqual({ conversation: { ...header, id: CONV, crew: [] } });
    expect(chat.getConversationDetail).toHaveBeenCalledWith(CONV, "u-1");
  });
  it("404 for an id that is not a uuid, without querying", async () => {
    expect((await getDetail("nope")).status).toBe(404);
    expect(chat.loadConversationAccess).not.toHaveBeenCalled();
  });
  it("404 when the conversation does not exist", async () => {
    chat.loadConversationAccess.mockResolvedValue(null);
    expect((await getDetail()).status).toBe(404);
  });
  it("404 for a third party on a DM and for an ex-member on a group chat", async () => {
    signIn("stranger");
    expect((await getDetail()).status).toBe(404);
    chat.loadConversationAccess.mockResolvedValue(groupAccess({ isMember: false }));
    expect((await getDetail()).status).toBe(404);
    expect(chat.getConversationDetail).not.toHaveBeenCalled();
  });
  it("401 without a session", async () => {
    state.session = null;
    expect((await getDetail()).status).toBe(401);
  });
});

describe("GET /api/conversations/[id]/messages", () => {
  it("returns { messages, hasMore } with no-store", async () => {
    const res = await getMsgs();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(await res.json()).toEqual({ messages: [message], hasMore: false });
    expect(chat.loadConversationAccess).toHaveBeenCalledWith(CONV, "u-1");
  });
  it("passes after and before to the data layer as Dates", async () => {
    await getMsgs("?after=2026-11-28T10:00:00.000Z");
    expect(chat.listMessages).toHaveBeenLastCalledWith(CONV, expect.objectContaining({ after: new Date("2026-11-28T10:00:00.000Z") }));
    await getMsgs("?before=2026-11-27T10:00:00.000Z");
    expect(chat.listMessages).toHaveBeenLastCalledWith(CONV, expect.objectContaining({ before: new Date("2026-11-27T10:00:00.000Z") }));
  });
  it("400 for an unparseable cursor", async () => {
    expect((await getMsgs("?after=yesterday")).status).toBe(400);
    expect(chat.listMessages).not.toHaveBeenCalled();
  });
  it("404 for a non-uuid id and for a non-participant", async () => {
    expect((await getMsgs("", "nope")).status).toBe(404);
    signIn("stranger");
    expect((await getMsgs()).status).toBe(404);
    expect(chat.listMessages).not.toHaveBeenCalled();
  });
  it("401 without a session", async () => {
    state.session = null;
    expect((await getMsgs()).status).toBe(401);
  });
});

describe("POST /api/conversations/[id]/messages", () => {
  it("posts as the session user and answers { conversationId, message }", async () => {
    const res = await postMsg({ body: "  hello  " });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ conversationId: CONV, message });
    expect(chat.postMessage).toHaveBeenCalledWith(CONV, "u-1", "hello");
    expect(limit.consumeChatAttempt).toHaveBeenCalledWith("u-1");
  });
  it("takes the sender from the session, never from the body", async () => {
    signIn("real-user");
    chat.loadConversationAccess.mockResolvedValue(dmAccess({ joinerId: "real-user" }));
    await postMsg({ body: "hi", senderId: "evil", userId: "evil" });
    expect(chat.postMessage).toHaveBeenCalledWith(CONV, "real-user", "hi");
    expect(JSON.stringify(chat.postMessage.mock.calls)).not.toContain("evil");
  });
  it("401 without a session, before touching data", async () => {
    state.session = null;
    expect((await postMsg()).status).toBe(401);
    expect(chat.loadConversationAccess).not.toHaveBeenCalled();
    writes();
  });
  it("403 for a foreign Origin", async () => {
    expect((await postMsg({ body: "hi" }, { origin: "https://evil.example" })).status).toBe(403);
    writes();
  });
  it("415 for a body that is not JSON", async () => {
    const res = await (msgs.POST as Handler)(withHeaders(send("POST", `/api/conversations/${CONV}/messages`, "hello"), { "content-type": "text/plain" }), idCtx(CONV));
    expect(res.status).toBe(415);
    writes();
  });
  it("404 for a non-uuid id and for a non-participant", async () => {
    expect((await postMsg({ body: "hi" }, {}, "nope")).status).toBe(404);
    signIn("stranger");
    expect((await postMsg()).status).toBe(404);
    writes();
  });
  it("404 for an ex-member posting to a group chat", async () => {
    chat.loadConversationAccess.mockResolvedValue(groupAccess({ isMember: false }));
    expect((await postMsg()).status).toBe(404);
    writes();
  });
  it("409 on a cancelled trip", async () => {
    chat.loadConversationAccess.mockResolvedValue(dmAccess({ tripStatus: "cancelled" }));
    expect((await postMsg()).status).toBe(409);
    writes();
  });
  it("400 for an empty, blank, over-long or missing body", async () => {
    for (const body of [{ body: "" }, { body: "   " }, { body: "a".repeat(2001) }, {}]) {
      expect((await postMsg(body)).status).toBe(400);
    }
    writes();
  });
  it("429 with Retry-After when rate-limited", async () => {
    limit.consumeChatAttempt.mockResolvedValue({ allowed: false, retryAfterSeconds: 42 });
    const res = await postMsg();
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("42");
    writes();
  });
});

describe("POST /api/conversations/[id]/read", () => {
  it("marks read for the session user and answers the unread counts", async () => {
    const res = await postRead();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ unreadTotal: 0, hasSent: true });
    expect(chat.markRead).toHaveBeenCalledWith(CONV, "u-1");
  });
  it("401, 403 cross-origin, 415 and 404 refuse before writing", async () => {
    expect((await postRead({ origin: "https://evil.example" })).status).toBe(403);
    expect((await (read.POST as Handler)(withHeaders(send("POST", `/api/conversations/${CONV}/read`, "x"), { "content-type": "text/plain" }), idCtx(CONV))).status).toBe(415);
    expect((await postRead({}, "nope")).status).toBe(404);
    signIn("stranger");
    expect((await postRead()).status).toBe(404);
    state.session = null;
    expect((await postRead()).status).toBe(401);
    expect(chat.markRead).not.toHaveBeenCalled();
  });
});

describe("GET /api/conversations/direct", () => {
  it("looks up the caller's DM for a trip and answers { conversationId, header }", async () => {
    const res = await getDirect(`?tripId=${TRIP}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(await res.json()).toEqual({ conversationId: CONV, header });
    expect(chat.findDirect).toHaveBeenCalledWith(TRIP, "u-1");
  });
  it("403 for a joiner asking about someone else's DM", async () => {
    expect((await getDirect(`?tripId=${TRIP}&joinerId=someone-else`)).status).toBe(403);
    expect(chat.findDirect).not.toHaveBeenCalled();
  });
  it("401 without a session", async () => {
    state.session = null;
    expect((await getDirect(`?tripId=${TRIP}`)).status).toBe(401);
  });
  it("403 when the organizer looks up a user with no link to the trip and no DM", async () => {
    signIn("org-1");
    chat.findDirect.mockResolvedValue({ conversationId: null, header });
    expect((await getDirect(`?tripId=${TRIP}&joinerId=u-9`)).status).toBe(403);
  });
  it("the organizer can look up a linked user, or an existing DM", async () => {
    signIn("org-1");
    chat.loadDirectStart.mockResolvedValue({ organizerId: "org-1", status: "active", targetHasLink: true });
    chat.findDirect.mockResolvedValue({ conversationId: null, header });
    expect((await getDirect(`?tripId=${TRIP}&joinerId=u-9`)).status).toBe(200);
    chat.loadDirectStart.mockResolvedValue({ organizerId: "org-1", status: "active", targetHasLink: false });
    chat.findDirect.mockResolvedValue({ conversationId: CONV, header });
    expect((await getDirect(`?tripId=${TRIP}&joinerId=u-9`)).status).toBe(200);
  });
  it("400 when the organizer gives no joinerId", async () => {
    signIn("org-1");
    expect((await getDirect(`?tripId=${TRIP}`)).status).toBe(400);
    expect(chat.findDirect).not.toHaveBeenCalled();
  });
});

describe("POST /api/conversations/direct", () => {
  it("starts the DM as the session user (joiner side) and answers { conversationId, message }", async () => {
    const res = await postDirect({ tripId: TRIP, body: " Any room left? " });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ conversationId: CONV, message });
    expect(chat.startDirect).toHaveBeenCalledWith(TRIP, "u-1", expect.objectContaining({ id: "u-1" }), "Any room left?");
    expect(limit.consumeChatAttempt).toHaveBeenCalledWith("u-1");
  });
  it("lets the organizer start a DM with a user who has a request or membership", async () => {
    signIn("org-1");
    chat.loadDirectStart.mockResolvedValue({ organizerId: "org-1", status: "active", targetHasLink: true });
    expect((await postDirect({ tripId: TRIP, joinerId: "u-9", body: "Welcome" })).status).toBe(200);
    expect(chat.startDirect).toHaveBeenCalledWith(TRIP, "u-9", expect.objectContaining({ id: "org-1" }), "Welcome");
  });
  it("403 for the organizer messaging a user with no request or membership", async () => {
    signIn("org-1");
    expect((await postDirect({ tripId: TRIP, joinerId: "stranger", body: "hi" })).status).toBe(403);
    writes();
  });
  it("403 for a joiner passing a foreign joinerId", async () => {
    expect((await postDirect({ tripId: TRIP, joinerId: "someone-else", body: "hi" })).status).toBe(403);
    writes();
  });
  it("409 for a joiner on a cancelled trip", async () => {
    chat.loadDirectStart.mockResolvedValue({ organizerId: "org-1", status: "cancelled", targetHasLink: false });
    expect((await postDirect({ tripId: TRIP, body: "hi" })).status).toBe(409);
    writes();
  });
  it("404 when the trip does not exist", async () => {
    chat.loadDirectStart.mockResolvedValue(null);
    expect((await postDirect({ tripId: TRIP, body: "hi" })).status).toBe(404);
    writes();
  });
  it("400 for a bad body (blank, non-uuid trip)", async () => {
    expect((await postDirect({ tripId: TRIP, body: "  " })).status).toBe(400);
    expect((await postDirect({ tripId: "nope", body: "hi" })).status).toBe(400);
    writes();
  });
  it("401, 403 cross-origin and 415 refuse before writing", async () => {
    expect((await postDirect({ tripId: TRIP, body: "hi" }, { origin: "https://evil.example" })).status).toBe(403);
    expect((await (direct.POST as Handler)(withHeaders(send("POST", "/api/conversations/direct", "x"), { "content-type": "text/plain" }))).status).toBe(415);
    state.session = null;
    expect((await postDirect({ tripId: TRIP, body: "hi" })).status).toBe(401);
    writes();
  });
  it("429 with Retry-After when rate-limited", async () => {
    limit.consumeChatAttempt.mockResolvedValue({ allowed: false, retryAfterSeconds: 7 });
    const res = await postDirect({ tripId: TRIP, body: "hi" });
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("7");
    writes();
  });
});
