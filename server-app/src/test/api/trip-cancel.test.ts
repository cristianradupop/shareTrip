import { beforeEach, describe, expect, it, vi } from "vitest";
import { ctx, reset, send, state, userSession } from "../helpers";

// POST /api/trips/[id]/cancel. @/data/trips is mocked.
const data = vi.hoisted(() => ({ cancelOrganizerTrip: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("@/db/client", async () => (await import("../helpers")).dbModule());
vi.mock("@/lib/auth", async () => (await import("../helpers")).authModule());
vi.mock("@/data/trips", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/data/trips")>()),
  cancelOrganizerTrip: data.cancelOrganizerTrip,
}));

const route = await import("../../app/api/trips/[id]/cancel/route");
const ID = "3f2b8a52-6c1d-4e0a-9d6b-0a1b2c3d4e5f";
const POST = route.POST as (r: Request, c: unknown) => Promise<Response>;
const call = (id = ID, req = send("POST", `/api/trips/${id}/cancel`)) => POST(req, ctx(id));

beforeEach(() => {
  reset();
  state.session = userSession("org-1");
  data.cancelOrganizerTrip.mockReset().mockResolvedValue("ok");
});

describe("POST /api/trips/[id]/cancel", () => {
  it("401 without a session, nothing is changed", async () => {
    state.session = null;
    expect((await call()).status).toBe(401);
    expect(data.cancelOrganizerTrip).not.toHaveBeenCalled();
  });

  it("403 for a foreign Origin, nothing is changed", async () => {
    const req = new Request(`http://app.test/api/trips/${ID}/cancel`, {
      method: "POST",
      headers: { origin: "https://evil.example", cookie: "better-auth.session_token=x" },
    });
    expect((await call(ID, req)).status).toBe(403);
    expect(data.cancelOrganizerTrip).not.toHaveBeenCalled();
  });

  it("404 for a malformed id, nothing is changed", async () => {
    expect((await call("not-a-uuid")).status).toBe(404);
    expect(data.cancelOrganizerTrip).not.toHaveBeenCalled();
  });

  it("cancels as the session user (the organizer id never comes from the request)", async () => {
    const res = await call();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(data.cancelOrganizerTrip).toHaveBeenCalledWith(ID, "org-1", expect.objectContaining({ id: "org-1", role: "user" }));
  });

  it("404 when the trip is not the caller's", async () => {
    data.cancelOrganizerTrip.mockResolvedValue("not_found");
    expect((await call()).status).toBe(404);
  });

  it("409 for a cancelled or past trip", async () => {
    data.cancelOrganizerTrip.mockResolvedValue("not_cancellable");
    expect((await call()).status).toBe(409);
  });
});
