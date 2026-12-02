import { beforeEach, describe, expect, it, vi } from "vitest";
import { get, reset, state, userSession } from "../helpers";

// GET /api/organizer/requests?limit=. @/data/trips is mocked.
const data = vi.hoisted(() => ({ getOrganizerPendingRequests: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("@/db/client", async () => (await import("../helpers")).dbModule());
vi.mock("@/lib/auth", async () => (await import("../helpers")).authModule());
vi.mock("@/data/trips", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/data/trips")>()),
  getOrganizerPendingRequests: data.getOrganizerPendingRequests,
}));

const route = await import("../../app/api/organizer/requests/route");
const list = (qs = "") => (route.GET as (r: Request) => Promise<Response>)(get(`/api/organizer/requests${qs}`));

const REQUEST = { tripId: "t1", userId: "u9", name: "Ana P.", verified: false };

beforeEach(() => {
  reset();
  state.session = userSession("org-1");
  data.getOrganizerPendingRequests.mockReset().mockResolvedValue([REQUEST]);
});

describe("GET /api/organizer/requests", () => {
  it("401 without a session, nothing is read", async () => {
    state.session = null;
    expect((await list()).status).toBe(401);
    expect(data.getOrganizerPendingRequests).not.toHaveBeenCalled();
  });

  it("defaults to 3 and passes the session user id", async () => {
    const res = await list();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ requests: [REQUEST] });
    expect(data.getOrganizerPendingRequests).toHaveBeenCalledWith("org-1", 3);
  });

  it("passes a valid limit and ignores a userId query", async () => {
    await list("?limit=10&userId=other");
    expect(data.getOrganizerPendingRequests).toHaveBeenCalledWith("org-1", 10);
  });

  it.each(["0", "11", "-1", "abc", "1.5", ""])("limit=%s gives 400 Invalid limit", async (v) => {
    const res = await list(`?limit=${v}`);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ ok: false, error: "Invalid limit" });
    expect(data.getOrganizerPendingRequests).not.toHaveBeenCalled();
  });

  it("is private and not cached", async () => {
    expect((await list()).headers.get("Cache-Control")).toBe("private, no-store");
  });
});
