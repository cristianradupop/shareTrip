import { beforeEach, describe, expect, it, vi } from "vitest";
import { get, reset, state, userSession } from "../helpers";

// GET /api/organizer/stats. @/data/trips is mocked.
const data = vi.hoisted(() => ({ getOrganizerStats: vi.fn(), getOrganizerNextTrip: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("@/db/client", async () => (await import("../helpers")).dbModule());
vi.mock("@/lib/auth", async () => (await import("../helpers")).authModule());
vi.mock("@/data/trips", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/data/trips")>()),
  getOrganizerStats: data.getOrganizerStats,
  getOrganizerNextTrip: data.getOrganizerNextTrip,
}));

const route = await import("../../app/api/organizer/stats/route");
const read = () => (route.GET as (r: Request) => Promise<Response>)(get("/api/organizer/stats"));

const STATS = { trips: 2, participants: 3, upcoming: 1, pendingRequests: 0, activeTrips: 1, openTrips: 1, seatsTaken: 4, seatsTotal: 8 };
const NEXT = { id: "t1", destinationCity: "Brasov" };

beforeEach(() => {
  reset();
  state.session = userSession("org-1");
  data.getOrganizerStats.mockReset().mockResolvedValue(STATS);
  data.getOrganizerNextTrip.mockReset().mockResolvedValue(NEXT);
});

describe("GET /api/organizer/stats", () => {
  it("401 without a session, nothing is read", async () => {
    state.session = null;
    expect((await read()).status).toBe(401);
    expect(data.getOrganizerStats).not.toHaveBeenCalled();
    expect(data.getOrganizerNextTrip).not.toHaveBeenCalled();
  });

  it("returns the stats and the next trip of the session user", async () => {
    const res = await read();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ stats: STATS, nextTrip: NEXT });
    expect(data.getOrganizerStats).toHaveBeenCalledWith("org-1");
    expect(data.getOrganizerNextTrip).toHaveBeenCalledWith("org-1");
  });

  it("nextTrip is null when there is no upcoming trip", async () => {
    data.getOrganizerNextTrip.mockResolvedValue(null);
    expect(await (await read()).json()).toMatchObject({ nextTrip: null });
  });
});
