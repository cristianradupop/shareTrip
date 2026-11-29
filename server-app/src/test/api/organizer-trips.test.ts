import { beforeEach, describe, expect, it, vi } from "vitest";
import { get, reset, state, userSession } from "../helpers";

const queries = vi.hoisted(() => ({ getOrganizerTrips: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("@/db/client", async () => (await import("../helpers")).dbModule());
vi.mock("@/lib/auth", async () => (await import("../helpers")).authModule());
vi.mock("@/data/trips", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/data/trips")>()),
  getOrganizerTrips: queries.getOrganizerTrips,
}));

const route = await import("../../app/api/organizer/trips/route");
const call = (query = "") => route.GET(get(`/api/organizer/trips${query}`));

beforeEach(() => {
  reset();
  state.session = userSession("session-user");
  queries.getOrganizerTrips.mockReset().mockResolvedValue({ trips: [{ id: "t1" }], total: 30 });
});

describe("GET /api/organizer/trips", () => {
  it("defaults to page 1 of 12 and returns PageInfo", async () => {
    const res = await call();

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ trips: [{ id: "t1" }], total: 30, page: 1, limit: 12, pageCount: 3 });
    expect(queries.getOrganizerTrips).toHaveBeenCalledWith(
      "session-user",
      expect.objectContaining({ page: 1, limit: 12 }),
    );
  });

  it("caps ?limit=500 at 100", async () => {
    await call("?limit=500");
    expect(queries.getOrganizerTrips).toHaveBeenCalledWith("session-user", expect.objectContaining({ limit: 100 }));
  });

  it("?page=2 asks for page 2 (offset 12 at the default size)", async () => {
    const res = await call("?page=2");
    expect(queries.getOrganizerTrips).toHaveBeenCalledWith(
      "session-user",
      expect.objectContaining({ page: 2, limit: 12 }),
    );
    expect(await res.json()).toMatchObject({ page: 2 });
  });

  it("keeps ?limit=6 for the dashboard preview", async () => {
    const res = await call("?limit=6");
    expect(queries.getOrganizerTrips).toHaveBeenCalledWith(
      "session-user",
      expect.objectContaining({ page: 1, limit: 6 }),
    );
    expect(await res.json()).toMatchObject({ limit: 6, pageCount: 5 });
  });

  it("returns 401 before querying when there is no session", async () => {
    state.session = null;
    const res = await call();
    expect(res.status).toBe(401);
    expect(queries.getOrganizerTrips).not.toHaveBeenCalled();
  });
});
