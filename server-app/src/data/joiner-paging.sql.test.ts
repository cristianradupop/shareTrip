import { beforeEach, describe, expect, it, vi } from "vitest";

const captured = vi.hoisted(() => ({ queries: [] as string[], params: [] as unknown[][] }));

vi.mock("server-only", () => ({}));
// Real drizzle query builder, no connection: logQuery runs before client.unsafe, which then fails and is swallowed.
vi.mock("@/db/client", async () => {
  const { drizzle } = await import("drizzle-orm/postgres-js");
  const db = drizzle.mock({
    logger: {
      logQuery: (q: string, params: unknown[]) => {
        captured.queries.push(q);
        captured.params.push(params);
      },
    },
  });
  return { db };
});
vi.mock("@/lib/auth", async () => (await import("../test/helpers")).authModule());

import { getJoinerRequests } from "./requests";
import {
  getJoinerTripCounts,
  getJoinerTripDetail,
  getJoinerTrips,
  getOrganizerTrips,
  toJoinerTripDetail,
} from "./trips";

async function sqlsOf(run: () => Promise<unknown>): Promise<string[]> {
  captured.queries.length = 0;
  captured.params.length = 0;
  await run().catch(() => undefined);
  return captured.queries.map((q) => q.replace(/\s+/g, " ").toLowerCase());
}

// Params of the rows statement (the one with LIMIT): the last one is OFFSET when present, else LIMIT.
const rowsParams = () => captured.params[captured.queries.findIndex((q) => q.toLowerCase().includes(" limit $"))];

const rowsOf = (qs: string[]) => qs.filter((q) => q.includes(" limit $"));
const countsOf = (qs: string[]) => qs.filter((q) => q.includes("count(") && !q.includes(" limit $"));

beforeEach(() => {
  captured.queries.length = 0;
});

describe("getOrganizerTrips paging SQL", () => {
  it("orders created_at desc, id desc with limit and offset in the rows statement", async () => {
    const qs = await sqlsOf(() => getOrganizerTrips("o1", { page: 2, limit: 12 }));
    const rows = rowsOf(qs);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatch(/order by "trips"\."created_at" desc, "trips"\."id" desc/);
    expect(rows[0]).toMatch(/limit \$\d+ offset \$\d+/);
    expect(rowsParams().slice(-2)).toEqual([12, 12]);
  });
  it("binds offset (page-1)*limit: page 3 with limit 5 binds 5 and 10", async () => {
    await sqlsOf(() => getOrganizerTrips("o1", { page: 3, limit: 5 }));
    expect(rowsParams().slice(-2)).toEqual([5, 10]);
  });
  it("has a separate count statement filtered by organizer", async () => {
    const qs = await sqlsOf(() => getOrganizerTrips("o1", { page: 1, limit: 12 }));
    const counts = countsOf(qs);
    expect(counts.length).toBeGreaterThanOrEqual(1);
    expect(counts[0]).toContain(`"organizer_id" = $`);
  });
});

describe("getJoinerTrips paging SQL", () => {
  it("upcoming: departure asc, id asc, limit/offset, not cancelled and departure >= today", async () => {
    const qs = await sqlsOf(() => getJoinerTrips("j1", { when: "upcoming", page: 1, limit: 12 }));
    const rows = rowsOf(qs);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatch(/order by "trips"\."departure_date" asc, "trips"\."id" asc/);
    expect(rows[0]).toMatch(/limit \$\d+( offset \$\d+)?$/);
    expect(rows[0]).not.toContain(" offset ");
    expect(rowsParams().at(-1)).toBe(12);
    expect(rows[0]).toMatch(/<> ('cancelled'|\$\d+)/);
    expect(rows[0]).toMatch(/"departure_date" >= \$\d+/);
    expect(rows[0]).not.toContain(" or ");
  });
  it("past: departure desc, id desc, limit/offset, uses or", async () => {
    const qs = await sqlsOf(() => getJoinerTrips("j1", { when: "past", page: 1, limit: 12 }));
    const rows = rowsOf(qs);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatch(/order by "trips"\."departure_date" desc, "trips"\."id" desc/);
    expect(rows[0]).toMatch(/limit \$\d+( offset \$\d+)?$/);
    expect(rows[0]).toContain(" or ");
  });
  it("runs a separate count statement scoped to the member", async () => {
    const qs = await sqlsOf(() => getJoinerTrips("j1", { when: "upcoming", page: 3, limit: 12 }));
    const counts = countsOf(qs);
    expect(counts.length).toBeGreaterThanOrEqual(1);
    expect(counts.join(" ")).toContain(`"trip_members"."user_id" = $`);
  });
});

describe("getJoinerTripCounts SQL", () => {
  it("counts members of the joiner and applies the upcoming rule", async () => {
    const qs = await sqlsOf(() => getJoinerTripCounts("j1"));
    expect(qs.length).toBeGreaterThanOrEqual(1);
    const all = qs.join(" ");
    expect(all).toContain("count(");
    expect(all).toContain(`"trip_members"."user_id" = $`);
    expect(all).toMatch(/"departure_date" >= \$\d+/);
  });
});

describe("getJoinerRequests paging SQL", () => {
  it("orders by trip_requests.created_at desc, trip_id desc with limit/offset", async () => {
    const qs = await sqlsOf(() => getJoinerRequests("j1", { page: 2, limit: 12 }));
    const rows = rowsOf(qs);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatch(/order by "trip_requests"\."created_at" desc, "trip_requests"\."trip_id" desc/);
    expect(rows[0]).toMatch(/limit \$\d+ offset \$\d+/);
    expect(rowsParams().slice(-2)).toEqual([12, 12]);
  });
  it("has a separate count statement scoped to the user", async () => {
    const qs = await sqlsOf(() => getJoinerRequests("j1", { page: 1, limit: 12 }));
    const counts = countsOf(qs);
    expect(counts.length).toBeGreaterThanOrEqual(1);
    expect(counts[0]).toContain(`"trip_requests"."user_id" = $`);
  });
});

describe("getJoinerTripDetail SQL", () => {
  it("keeps the qualified correlated subquery on trip_requests.trip_id = trips.id", async () => {
    const qs = await sqlsOf(() => getJoinerTripDetail("3f2b8c1e-5d4a-4e6f-9a7b-0c1d2e3f4a5b", "j1"));
    expect(qs).toHaveLength(1);
    expect(qs[0]).toContain(`"trip_requests"."trip_id" = "trips"."id"`);
    expect(qs[0]).toContain(`"trip_members"."trip_id" = "trips"."id"`);
  });
});

describe("toJoinerTripDetail", () => {
  const base = {
    id: "t1",
    destinationCity: "Lisbon",
    destinationCountry: "Portugal",
    departureDate: "2026-12-01",
    returnDate: "2026-12-05" as string | null,
    organizerName: "Bob P.",
    organizerImage: "https://x/o.jpg" as string | null,
    photoUrl: "https://x/p.jpg" as string | null,
    tripStatus: "active" as "active" | "full" | "cancelled",
  };

  it.each(["pending", "approved", "declined"] as const)("request in status %s", (status) => {
    const d = toJoinerTripDetail({ ...base, requestStatus: status, isMember: false });
    expect(d).toMatchObject({
      id: "t1",
      destinationCity: "Lisbon",
      organizerName: "Bob P.",
      organizerImage: "https://x/o.jpg",
      photoUrl: "https://x/p.jpg",
      myStatus: status,
      tripStatus: null,
    });
  });
  it("member only is approved, with tripStatus and null images", () => {
    const d = toJoinerTripDetail({ ...base, tripStatus: "full", requestStatus: null, isMember: true });
    expect(d).toMatchObject({
      id: "t1",
      myStatus: "approved",
      tripStatus: "full",
      photoUrl: null,
      organizerImage: null,
    });
  });
  it("member with a request: status from the request, tripStatus from the trip", () => {
    const d = toJoinerTripDetail({ ...base, tripStatus: "cancelled", requestStatus: "approved", isMember: true });
    expect(d).toMatchObject({ myStatus: "approved", tripStatus: "cancelled", photoUrl: "https://x/p.jpg" });
  });
  it("neither request nor membership gives null", () => {
    expect(toJoinerTripDetail({ ...base, requestStatus: null, isMember: false })).toBeNull();
  });
});
