import { beforeEach, describe, expect, it, vi } from "vitest";
import { ctx, get, reset, state, userSession } from "../helpers";

const queries = vi.hoisted(() => ({
  getJoinerOverview: vi.fn(),
  getSuggestedTrips: vi.fn(),
  getJoinerTripsPage: vi.fn(),
  getJoinerRequestsPage: vi.fn(),
  getUpcomingJoinerTrips: vi.fn(),
  getRecentJoinerRequests: vi.fn(),
  getJoinerTripDetail: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/db/client", async () => (await import("../helpers")).dbModule());
vi.mock("@/lib/auth", async () => (await import("../helpers")).authModule());
vi.mock("@/data/trips", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/data/trips")>()),
  getJoinerOverview: queries.getJoinerOverview,
  getSuggestedTrips: queries.getSuggestedTrips,
  getJoinerTripsPage: queries.getJoinerTripsPage,
  getUpcomingJoinerTrips: queries.getUpcomingJoinerTrips,
  getJoinerTripDetail: queries.getJoinerTripDetail,
}));
vi.mock("@/data/requests", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/data/requests")>()),
  getJoinerRequestsPage: queries.getJoinerRequestsPage,
  getRecentJoinerRequests: queries.getRecentJoinerRequests,
}));

const joinerRoutes = import.meta.glob("../../app/api/joiner/**/route.ts");
type Handler = (req: Request, c?: unknown) => Promise<Response>;

async function loadRoute(endpoint: "overview" | "trips" | "trips/[id]") {
  const key = `../../app/api/joiner/${endpoint}/route.ts`;
  const load = joinerRoutes[key];
  if (!load) {
    expect(load, `expected GET /api/joiner/${endpoint} to have a handler`).toBeTypeOf("function");
    throw new Error(`Missing Joiner read handler: ${endpoint}`);
  }
  return (await load()) as { GET: Handler };
}

const call = async (endpoint: "overview" | "trips", query = "") => {
  const route = await loadRoute(endpoint);
  return route.GET(get(`/api/joiner/${endpoint}${query}`));
};

const callDetail = async (id: string, query = "") => {
  const route = await loadRoute("trips/[id]");
  return route.GET(get(`/api/joiner/trips/${id}${query}`), ctx(id));
};

const TRIP = {
  id: "trip-1",
  destinationCity: "Lisbon",
  destinationCountry: "Portugal",
  departureDate: "2027-03-05",
  returnDate: null,
  organizerName: "Ana P.",
  status: "active",
};

const requestRows = [
  { tripId: "trip-pending", status: "pending", destinationCity: "Rome" },
  { tripId: "trip-approved", status: "approved", destinationCity: "Oslo" },
  { tripId: "trip-declined", status: "declined", destinationCity: "Kyoto" },
];

const noneRead = () => {
  expect(queries.getJoinerTripsPage).not.toHaveBeenCalled();
  expect(queries.getJoinerRequestsPage).not.toHaveBeenCalled();
  expect(queries.getUpcomingJoinerTrips).not.toHaveBeenCalled();
  expect(queries.getRecentJoinerRequests).not.toHaveBeenCalled();
  expect(queries.getSuggestedTrips).not.toHaveBeenCalled();
};

beforeEach(() => {
  reset();
  state.session = userSession("session-user");
  queries.getJoinerOverview.mockReset().mockResolvedValue({
    trips: 0,
    upcoming: 0,
    requests: { pending: 0, approved: 0, declined: 0 },
  });
  queries.getSuggestedTrips.mockReset().mockResolvedValue([]);
  queries.getJoinerTripsPage.mockReset().mockResolvedValue({ items: [TRIP], page: 1, size: 10, total: 1, pages: 1 });
  queries.getJoinerRequestsPage.mockReset().mockResolvedValue({ items: requestRows, page: 1, size: 10, total: 3, pages: 1 });
  queries.getUpcomingJoinerTrips.mockReset().mockResolvedValue([TRIP]);
  queries.getRecentJoinerRequests.mockReset().mockResolvedValue(requestRows);
  queries.getJoinerTripDetail.mockReset().mockResolvedValue(null);
});

// ?list=trips|requests: one paged section, { trips|requests, ...PageMeta }.
describe("GET /api/joiner/trips?list=", () => {
  it("list=trips returns { trips, ...PageMeta } and only reads that section", async () => {
    const res = await call("trips", "?list=trips&page=2&size=15");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ trips: [TRIP], page: 1, size: 10, total: 1, pages: 1 });
    expect(queries.getJoinerTripsPage).toHaveBeenCalledWith("session-user", { page: 2, size: 15 });
    expect(queries.getJoinerRequestsPage).not.toHaveBeenCalled();
    expect(queries.getUpcomingJoinerTrips).not.toHaveBeenCalled();
  });

  it("list=requests returns { requests, ...PageMeta }", async () => {
    const res = await call("trips", "?list=requests");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ requests: requestRows, page: 1, size: 10, total: 3, pages: 1 });
    expect(queries.getJoinerRequestsPage).toHaveBeenCalledWith("session-user", { page: 1, size: 10 });
    expect(queries.getJoinerTripsPage).not.toHaveBeenCalled();
  });

  it("clamps size=7 and page=0 to 10 and 1", async () => {
    await call("trips", "?list=trips&page=0&size=7");
    expect(queries.getJoinerTripsPage).toHaveBeenCalledWith("session-user", { page: 1, size: 10 });
  });

  // Changed by specs/organizer-ratings: the paged form now honours `when=past` (it used to ignore `when`).
  it("the paged form with when=past passes 'past' as the third argument", async () => {
    const res = await call("trips", "?list=trips&when=past&page=2&size=15");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ trips: [TRIP], page: 1, size: 10, total: 1, pages: 1 });
    expect(queries.getJoinerTripsPage).toHaveBeenCalledWith("session-user", { page: 2, size: 15 }, "past");
    expect(queries.getUpcomingJoinerTrips).not.toHaveBeenCalled();
  });

  it("the paged form without `when` passes no filter", async () => {
    await call("trips", "?list=trips&page=1&size=10");
    expect(queries.getJoinerTripsPage.mock.calls[0][2]).toBeUndefined();
  });

  it.each(["upcoming", "future", "PAST", ""])("the paged form with when=%j is a 400 and nothing is read", async (when) => {
    const res = await call("trips", `?list=trips&when=${when}&page=1&size=10`);
    expect(res.status).toBe(400);
    noneRead();
  });

  it.each(["bogus", "", "TRIPS", "trips,requests"])("list=%j is a 400 and nothing is read", async (list) => {
    const res = await call("trips", `?list=${list}`);
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ ok: false });
    noneRead();
  });

  it("no list is a 400 'Unknown list' and nothing is read, even with page and size", async () => {
    const res = await call("trips", "?page=2&size=15");
    expect(res.status).toBe(400);
    expect(JSON.stringify(await res.json())).toContain("Unknown list");
    noneRead();
  });

  it("401 without a session, nothing is read", async () => {
    state.session = null;
    expect((await call("trips", "?list=trips")).status).toBe(401);
    expect((await call("trips")).status).toBe(401);
    noneRead();
  });
});

describe("GET /api/joiner/trips previews (limit)", () => {
  it("list=trips&when=upcoming&limit=2 returns { trips } with no PageMeta", async () => {
    const res = await call("trips", "?list=trips&when=upcoming&limit=2");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ trips: [TRIP] });
    expect(queries.getUpcomingJoinerTrips).toHaveBeenCalledWith("session-user", 2);
    expect(queries.getJoinerTripsPage).not.toHaveBeenCalled();
  });

  it("list=requests&limit=3 returns { requests } with no PageMeta", async () => {
    const res = await call("trips", "?list=requests&limit=3");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ requests: requestRows });
    expect(queries.getRecentJoinerRequests).toHaveBeenCalledWith("session-user", 3);
    expect(queries.getJoinerRequestsPage).not.toHaveBeenCalled();
  });

  it("list=suggested&limit=3 returns { suggestedTrips }", async () => {
    queries.getSuggestedTrips.mockResolvedValue([{ id: "s1" }]);
    const res = await call("trips", "?list=suggested&limit=3");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ suggestedTrips: [{ id: "s1" }] });
    expect(queries.getSuggestedTrips).toHaveBeenCalledWith("session-user", 3);
  });

  it.each([
    ["list=trips&when=upcoming", "getUpcomingJoinerTrips"],
    ["list=requests", "getRecentJoinerRequests"],
    ["list=suggested", "getSuggestedTrips"],
  ] as const)("%s: limit=999 is capped at 50", async (q, fn) => {
    const res = await call("trips", `?${q}&limit=999`);
    expect(res.status).toBe(200);
    expect(queries[fn]).toHaveBeenCalledWith("session-user", 50);
  });

  it("list=trips&limit=2 without `when` is a 400 'Unknown filter'", async () => {
    const res = await call("trips", "?list=trips&limit=2");
    expect(res.status).toBe(400);
    expect(JSON.stringify(await res.json())).toContain("Unknown filter");
    noneRead();
  });

  it("list=trips&when=past&limit=2 is a 400", async () => {
    const res = await call("trips", "?list=trips&when=past&limit=2");
    expect(res.status).toBe(400);
    noneRead();
  });

  it("list=suggested without a limit is a 400 'Missing limit'", async () => {
    const res = await call("trips", "?list=suggested");
    expect(res.status).toBe(400);
    expect(JSON.stringify(await res.json())).toContain("Missing limit");
    noneRead();
  });

  it("list=suggested with an invalid limit is a 400", async () => {
    for (const limit of ["0", "-1", "abc"]) {
      const res = await call("trips", `?list=suggested&limit=${limit}`);
      expect(res.status).toBe(400);
    }
    expect(queries.getSuggestedTrips).not.toHaveBeenCalled();
  });

  it("previews use the session user, not a supplied userId", async () => {
    await call("trips", "?list=requests&limit=3&userId=other-user");
    expect(JSON.stringify(queries.getRecentJoinerRequests.mock.calls)).not.toContain("other-user");
  });

  it("401 without a session, nothing is read", async () => {
    state.session = null;
    expect((await call("trips", "?list=requests&limit=3")).status).toBe(401);
    noneRead();
  });
});

describe("GET /api/joiner/overview", () => {
  it("returns empty trip and request counts for the signed-in joiner", async () => {
    const res = await call("overview");

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      overview: { trips: 0, requests: { pending: 0, approved: 0, declined: 0 } },
    });
    expect(queries.getJoinerOverview).toHaveBeenCalledWith("session-user");
  });

  it("returns populated counts including upcoming, using the session user, not a supplied userId", async () => {
    queries.getJoinerOverview.mockResolvedValue({
      trips: 2,
      upcoming: 1,
      requests: { pending: 1, approved: 3, declined: 2 },
    });

    const res = await call("overview", "?userId=other-user");

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      overview: { trips: 2, upcoming: 1, requests: { pending: 1, approved: 3, declined: 2 } },
    });
    expect(queries.getJoinerOverview).toHaveBeenCalledTimes(1);
    expect(queries.getJoinerOverview).toHaveBeenCalledWith("session-user");
    expect(JSON.stringify(queries.getJoinerOverview.mock.calls)).not.toContain("other-user");
  });

  it("returns 401 before querying when there is no session", async () => {
    state.session = null;

    const res = await call("overview");

    expect(res.status).toBe(401);
    expect(queries.getJoinerOverview).not.toHaveBeenCalled();
  });
});

describe("GET /api/joiner/trips/[id]", () => {
  const ID = "3f2b8a52-6c1d-4e0a-9d6b-0a1b2c3d4e5f";
  const DETAIL = {
    id: ID,
    destinationCity: "Lisbon",
    destinationCountry: "Portugal",
    departureDate: "2027-03-05",
    returnDate: null,
    organizerName: "Ana P.",
    organizerImage: null,
    photoUrl: null,
    tripStatus: null,
    myStatus: "pending",
  };

  it("401 without a session, nothing is read", async () => {
    state.session = null;
    expect((await callDetail(ID)).status).toBe(401);
    expect(queries.getJoinerTripDetail).not.toHaveBeenCalled();
  });

  it("404 'Trip not found' for a non-uuid id, nothing is read", async () => {
    const res = await callDetail("not-a-uuid");
    expect(res.status).toBe(404);
    expect(JSON.stringify(await res.json())).toContain("Trip not found");
    expect(queries.getJoinerTripDetail).not.toHaveBeenCalled();
  });

  it("404 when the caller has no request or membership (data layer returns null)", async () => {
    const res = await callDetail(ID);
    expect(res.status).toBe(404);
    expect(queries.getJoinerTripDetail).toHaveBeenCalledWith(ID, "session-user");
  });

  it("200 { trip } called with the session user, ignoring ?userId, no-store", async () => {
    queries.getJoinerTripDetail.mockResolvedValue(DETAIL);
    const res = await callDetail(ID, "?userId=other-user");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ trip: DETAIL });
    expect(res.headers.get("cache-control")).toContain("no-store");
    expect(queries.getJoinerTripDetail).toHaveBeenCalledTimes(1);
    expect(queries.getJoinerTripDetail).toHaveBeenCalledWith(ID, "session-user");
    expect(JSON.stringify(queries.getJoinerTripDetail.mock.calls)).not.toContain("other-user");
  });
});
