import { beforeEach, describe, expect, it, vi } from "vitest";
import { get, reset, state, userSession } from "../helpers";

// GET /api/organizer/trips. @/data/trips is mocked.
//   ?limit=n (dashboard preview): legacy { trips }, via getOrganizerTrips(id, limit), limit capped at 50.
//   no limit: paged, { trips, ...PageMeta } from getOrganizerTripsPage(id, { page, size }) -> { items, ...PageMeta }.
const data = vi.hoisted(() => ({ getOrganizerTrips: vi.fn(), getOrganizerTripsPage: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("@/db/client", async () => (await import("../helpers")).dbModule());
vi.mock("@/lib/auth", async () => (await import("../helpers")).authModule());
vi.mock("@/data/trips", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/data/trips")>()),
  getOrganizerTrips: data.getOrganizerTrips,
  getOrganizerTripsPage: data.getOrganizerTripsPage,
}));

const route = await import("../../app/api/organizer/trips/route");
const list = (qs = "") => (route.GET as (r: Request) => Promise<Response>)(get(`/api/organizer/trips${qs}`));

const TRIP = { id: "t1", destinationCity: "Lisbon" };
const META = { page: 1, size: 10, total: 1, pages: 1 };

beforeEach(() => {
  reset();
  state.session = userSession("org-1");
  data.getOrganizerTrips.mockReset().mockResolvedValue([TRIP]);
  data.getOrganizerTripsPage.mockReset().mockResolvedValue({ items: [TRIP], ...META });
});

describe("GET /api/organizer/trips with limit (legacy)", () => {
  it("limit=6 returns { trips } only and does not page", async () => {
    const res = await list("?limit=6");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ trips: [TRIP] });
    expect(data.getOrganizerTrips).toHaveBeenCalledWith("org-1", 6);
    expect(data.getOrganizerTripsPage).not.toHaveBeenCalled();
  });

  it("caps the limit at 50", async () => {
    await list("?limit=500");
    expect(data.getOrganizerTrips).toHaveBeenCalledWith("org-1", 50);
  });
});

describe("GET /api/organizer/trips without limit (paged)", () => {
  it("no params gives page 1, size 10 and the meta", async () => {
    const res = await list();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ trips: [TRIP], ...META });
    expect(data.getOrganizerTripsPage).toHaveBeenCalledWith("org-1", { page: 1, size: 10 });
    expect(data.getOrganizerTrips).not.toHaveBeenCalled();
  });

  it("passes a valid page and size", async () => {
    await list("?page=2&size=15");
    expect(data.getOrganizerTripsPage).toHaveBeenCalledWith("org-1", { page: 2, size: 15 });
  });

  it("clamps size=7 and page=abc to 10 and 1", async () => {
    await list("?size=7&page=abc");
    expect(data.getOrganizerTripsPage).toHaveBeenCalledWith("org-1", { page: 1, size: 10 });
  });

  it("never asks for more than 50 rows", async () => {
    await list("?size=500");
    expect(data.getOrganizerTripsPage.mock.calls[0][1].size).toBeLessThanOrEqual(50);
  });

  it("always uses the session user, never a userId from the query", async () => {
    await list("?userId=other");
    expect(data.getOrganizerTripsPage.mock.calls[0][0]).toBe("org-1");
  });

  it("401 without a session, nothing is read", async () => {
    state.session = null;
    expect((await list()).status).toBe(401);
    expect(data.getOrganizerTripsPage).not.toHaveBeenCalled();
    expect(data.getOrganizerTrips).not.toHaveBeenCalled();
  });
});
