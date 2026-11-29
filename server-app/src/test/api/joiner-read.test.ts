import { beforeEach, describe, expect, it, vi } from "vitest";
import { get, reset, state, userSession } from "../helpers";

const queries = vi.hoisted(() => ({
  getJoinerOverview: vi.fn(),
  getJoinerTrips: vi.fn(),
  getJoinerRequests: vi.fn(),
  getSuggestedTrips: vi.fn(),
  getJoinerTripDetail: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/db/client", async () => (await import("../helpers")).dbModule());
vi.mock("@/lib/auth", async () => (await import("../helpers")).authModule());
vi.mock("@/data/trips", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/data/trips")>()),
  getJoinerOverview: queries.getJoinerOverview,
  getJoinerTrips: queries.getJoinerTrips,
  getSuggestedTrips: queries.getSuggestedTrips,
  getJoinerTripDetail: queries.getJoinerTripDetail,
}));
vi.mock("@/data/requests", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/data/requests")>()),
  getJoinerRequests: queries.getJoinerRequests,
}));

const joinerRoutes = import.meta.glob("../../app/api/joiner/**/route.ts");
type Handler = (req: Request, c?: unknown) => Promise<Response>;
type Endpoint = "overview" | "trips" | "requests" | "trips/[id]";

async function loadRoute(endpoint: Endpoint) {
  const key = `../../app/api/joiner/${endpoint}/route.ts`;
  const load = joinerRoutes[key];
  if (!load) {
    expect(load, `expected GET /api/joiner/${endpoint} to have a handler`).toBeTypeOf("function");
    throw new Error(`Missing Joiner read handler: ${endpoint}`);
  }
  return (await load()) as { GET: Handler };
}

const call = async (endpoint: "overview" | "trips" | "requests", query = "") => {
  const route = await loadRoute(endpoint);
  return route.GET(get(`/api/joiner/${endpoint}${query}`));
};

const TRIP_ID = "3f2b8c1e-5d4a-4e6f-9a7b-0c1d2e3f4a5b";
const callDetail = async (id: string, query = "") => {
  const route = await loadRoute("trips/[id]");
  return route.GET(get(`/api/joiner/trips/${id}${query}`), { params: Promise.resolve({ id }) });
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

const pageResult = () => ({ trips: [] as unknown[], counts: { upcoming: 30, past: 5 } });

beforeEach(() => {
  reset();
  state.session = userSession("session-user");
  queries.getJoinerOverview.mockReset().mockResolvedValue({
    trips: 0,
    upcoming: 0,
    requests: { pending: 0, approved: 0, declined: 0 },
  });
  queries.getJoinerTrips.mockReset().mockResolvedValue(pageResult());
  queries.getJoinerRequests.mockReset().mockResolvedValue({ requests: [], total: 0 });
  queries.getSuggestedTrips.mockReset().mockResolvedValue([]);
  queries.getJoinerTripDetail.mockReset().mockResolvedValue(null);
});

describe("GET /api/joiner/overview", () => {
  it("returns empty counts, including upcoming, for the signed-in joiner", async () => {
    const res = await call("overview");

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      overview: { trips: 0, upcoming: 0, requests: { pending: 0, approved: 0, declined: 0 } },
    });
    expect(queries.getJoinerOverview).toHaveBeenCalledWith("session-user");
  });

  it("returns populated counts using the session user, not a supplied userId", async () => {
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

describe("GET /api/joiner/trips", () => {
  it("defaults to the upcoming view, page 1 of 12, with PageInfo, counts and when", async () => {
    const res = await call("trips");

    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      trips: [],
      when: "upcoming",
      counts: { upcoming: 30, past: 5 },
      total: 30,
      page: 1,
      limit: 12,
      pageCount: 3,
    });
    expect(queries.getJoinerTrips).toHaveBeenCalledWith(
      "session-user",
      expect.objectContaining({ when: "upcoming", page: 1, limit: 12 }),
    );
  });

  it("caps ?limit=500 at 100", async () => {
    await call("trips", "?limit=500");
    expect(queries.getJoinerTrips).toHaveBeenCalledWith("session-user", expect.objectContaining({ limit: 100 }));
  });

  it("passes when=past through and the total follows the past count", async () => {
    const res = await call("trips", "?when=past");
    expect(queries.getJoinerTrips).toHaveBeenCalledWith("session-user", expect.objectContaining({ when: "past" }));
    expect(await res.json()).toMatchObject({ when: "past", total: 5, pageCount: 1 });
  });

  it("returns the memberships and no requests", async () => {
    queries.getJoinerTrips.mockResolvedValue({ ...pageResult(), trips: [TRIP] });
    const body = await (await call("trips")).json();
    expect(body.trips).toEqual([TRIP]);
    expect(body).not.toHaveProperty("requests");
  });

  it("does not call getSuggestedTrips without suggested=1", async () => {
    const res = await call("trips");
    expect(queries.getSuggestedTrips).not.toHaveBeenCalled();
    expect(await res.json()).not.toHaveProperty("suggestedTrips");
  });

  it("calls getSuggestedTrips with suggested=1 and returns them", async () => {
    queries.getSuggestedTrips.mockResolvedValue([{ id: "s1" }]);
    const res = await call("trips", "?suggested=1");
    expect(queries.getSuggestedTrips).toHaveBeenCalledTimes(1);
    expect(queries.getSuggestedTrips.mock.calls[0][0]).toBe("session-user");
    expect((await res.json()).suggestedTrips).toEqual([{ id: "s1" }]);
  });

  it("uses the session user, never a supplied userId", async () => {
    await call("trips", "?userId=other-user");
    expect(queries.getJoinerTrips).toHaveBeenCalledTimes(1);
    expect(queries.getJoinerTrips.mock.calls[0][0]).toBe("session-user");
    expect(JSON.stringify(queries.getJoinerTrips.mock.calls)).not.toContain("other-user");
  });

  it("returns 401 before querying when there is no session", async () => {
    state.session = null;

    const res = await call("trips");

    expect(res.status).toBe(401);
    expect(queries.getJoinerTrips).not.toHaveBeenCalled();
    expect(queries.getSuggestedTrips).not.toHaveBeenCalled();
  });
});

describe("GET /api/joiner/requests", () => {
  it("returns one default page with PageInfo", async () => {
    queries.getJoinerRequests.mockResolvedValue({ requests: requestRows, total: 25 });

    const res = await call("requests");

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.requests).toEqual(requestRows);
    expect(body).toMatchObject({ total: 25, page: 1, limit: 12, pageCount: 3 });
    expect(queries.getJoinerRequests).toHaveBeenCalledWith(
      "session-user",
      expect.objectContaining({ page: 1, limit: 12 }),
    );
  });

  it("pages, caps the limit and ignores a supplied userId", async () => {
    await call("requests", "?page=2&limit=500&userId=other-user");
    expect(queries.getJoinerRequests).toHaveBeenCalledWith(
      "session-user",
      expect.objectContaining({ page: 2, limit: 100 }),
    );
    expect(JSON.stringify(queries.getJoinerRequests.mock.calls)).not.toContain("other-user");
  });

  it("returns 401 before querying when there is no session", async () => {
    state.session = null;
    const res = await call("requests");
    expect(res.status).toBe(401);
    expect(queries.getJoinerRequests).not.toHaveBeenCalled();
  });
});

describe("GET /api/joiner/trips/[id]", () => {
  const detail = { id: TRIP_ID, destinationCity: "Lisbon", myStatus: "approved", tripStatus: "active" };

  it("returns 200 with the caller's own trip, looked up by the session user", async () => {
    queries.getJoinerTripDetail.mockResolvedValue(detail);

    const res = await callDetail(TRIP_ID, "?userId=other-user");

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ trip: detail });
    expect(queries.getJoinerTripDetail).toHaveBeenCalledWith(TRIP_ID, "session-user");
    expect(JSON.stringify(queries.getJoinerTripDetail.mock.calls)).not.toContain("other-user");
  });

  it("returns 404 for a non-uuid id without querying", async () => {
    const res = await callDetail("example-1");
    expect(res.status).toBe(404);
    expect(queries.getJoinerTripDetail).not.toHaveBeenCalled();
  });

  it("returns 404 when the caller has no request or membership", async () => {
    queries.getJoinerTripDetail.mockResolvedValue(null);
    const res = await callDetail(TRIP_ID);
    expect(res.status).toBe(404);
  });

  it("returns 401 before querying when there is no session", async () => {
    state.session = null;
    const res = await callDetail(TRIP_ID);
    expect(res.status).toBe(401);
    expect(queries.getJoinerTripDetail).not.toHaveBeenCalled();
  });
});
