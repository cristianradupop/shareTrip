import { beforeEach, describe, expect, it, vi } from "vitest";
import { ctx, get, reset, state, userSession } from "../helpers";

// Approach: @/data/trips is mocked so we assert exactly what the handler passes to the data layer.
const getPublicTrip = vi.fn();
const getTripParticipants = vi.fn();

vi.mock("server-only", () => ({}));
vi.mock("@/db/client", async () => (await import("../helpers")).dbModule());
vi.mock("@/lib/auth", async () => (await import("../helpers")).authModule());
vi.mock("@/data/trips", () => ({
  getPublicTrip: (...a: unknown[]) => getPublicTrip(...a),
  getTripParticipants: (...a: unknown[]) => getTripParticipants(...a),
  getOrganizerTripForEdit: vi.fn(),
  updateOrganizerTrip: vi.fn(),
}));

const route = await import("../../app/api/trips/[id]/route");
type Handler = (req: Request, c: ReturnType<typeof ctx>) => Promise<Response>;
const GET = (route as unknown as { GET: Handler }).GET;

const ID = "3f2b8a52-6c1d-4e0a-9d6b-0a1b2c3d4e5f";
const trip = { id: ID, city: "Lisbon", country: "Portugal", organizerName: "Ana P.", organizerImage: null };

beforeEach(() => {
  reset();
  getPublicTrip.mockReset().mockResolvedValue({ trip, organizerId: "org-1" });
  getTripParticipants.mockReset().mockResolvedValue([]);
});

describe("GET /api/trips/[id]", () => {
  it("is public: 200 with isOwner false, called with (id, undefined)", async () => {
    const res = await GET(new Request(`http://app.test/api/trips/${ID}`), ctx(ID));
    expect(res.status).toBe(200);
    expect(getPublicTrip).toHaveBeenCalledWith(ID, undefined);
    const body = await res.json();
    expect(body).toEqual({ trip, isOwner: false });
  });

  it("never exposes organizerId or an email", async () => {
    const res = await GET(new Request(`http://app.test/api/trips/${ID}`), ctx(ID));
    const text = await res.text();
    expect(text).not.toContain("organizerId");
    expect(text).not.toContain("org-1");
    expect(text).not.toMatch(/email/i);
  });

  it("passes the session viewer {id, gender} to the data layer", async () => {
    const base = userSession("user-7")!;
    state.session = { user: { ...base.user, gender: "female" }, session: base.session };
    const res = await GET(get(`/api/trips/${ID}`), ctx(ID));
    expect(res.status).toBe(200);
    expect(getPublicTrip).toHaveBeenCalledWith(ID, { id: "user-7", gender: "female" });
    expect((await res.json()).isOwner).toBe(false);
  });

  it("isOwner is true when the session user is the organizer", async () => {
    state.session = userSession("org-1");
    const res = await GET(get(`/api/trips/${ID}`), ctx(ID));
    expect((await res.json()).isOwner).toBe(true);
  });

  it("a malformed id is 404 and never reaches the data layer", async () => {
    const res = await GET(new Request("http://app.test/api/trips/not-a-uuid"), ctx("not-a-uuid"));
    expect(res.status).toBe(404);
    expect(getPublicTrip).not.toHaveBeenCalled();
  });

  it("a trip that is not visible (null) is 404", async () => {
    getPublicTrip.mockResolvedValue(null);
    const res = await GET(new Request(`http://app.test/api/trips/${ID}`), ctx(ID));
    expect(res.status).toBe(404);
  });

  it("sends Cache-Control: private, no-store", async () => {
    const res = await GET(new Request(`http://app.test/api/trips/${ID}`), ctx(ID));
    expect(res.headers.get("cache-control")).toBe("private, no-store");
  });
});

describe("GET /api/trips/[id] participants", () => {
  const list = [{ id: "u2", name: "Ion P.", image: null, verified: false, travelStyles: ["budget"] }];

  it("anonymous: no participants key and the data layer is not called", async () => {
    const res = await GET(new Request(`http://app.test/api/trips/${ID}`), ctx(ID));
    expect(await res.json()).not.toHaveProperty("participants");
    expect(getTripParticipants).not.toHaveBeenCalled();
  });

  it("logged in: called with (id, organizerId) and the list is in the body", async () => {
    state.session = userSession("user-7");
    getTripParticipants.mockResolvedValue(list);
    const res = await GET(get(`/api/trips/${ID}`), ctx(ID));
    expect(getTripParticipants).toHaveBeenCalledWith(ID, "org-1");
    expect((await res.json()).participants).toEqual(list);
  });

  it("logged in, nobody joined: participants is []", async () => {
    state.session = userSession("user-7");
    const res = await GET(get(`/api/trips/${ID}`), ctx(ID));
    expect((await res.json()).participants).toEqual([]);
  });

  it("with participants the response adds no top-level organizerId and no org-1 or email", async () => {
    state.session = userSession("user-7");
    getTripParticipants.mockResolvedValue(list);
    const text = await (await GET(get(`/api/trips/${ID}`), ctx(ID))).text();
    expect(text).not.toContain("organizerId");
    expect(text).not.toContain("org-1");
    expect(text).not.toMatch(/email/i);
  });

  it("a hidden trip is 404 and participants are not read", async () => {
    state.session = userSession("user-7");
    getPublicTrip.mockResolvedValue(null);
    const res = await GET(get(`/api/trips/${ID}`), ctx(ID));
    expect(res.status).toBe(404);
    expect(getTripParticipants).not.toHaveBeenCalled();
  });
});
