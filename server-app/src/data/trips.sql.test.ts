import { beforeEach, describe, expect, it, vi } from "vitest";

const captured = vi.hoisted(() => ({ queries: [] as string[] }));

vi.mock("server-only", () => ({}));
// Real drizzle query builder, no connection: logQuery runs before client.unsafe, which then fails and is swallowed.
vi.mock("@/db/client", async () => {
  const { drizzle } = await import("drizzle-orm/postgres-js");
  const db = drizzle.mock({ logger: { logQuery: (q: string) => void captured.queries.push(q) } });
  return { db };
});

import {
  getFeed,
  getJoinerOverview,
  getJoinerTripDetail,
  getOrganizerStats,
  getOrganizerTripForEdit,
  getOrganizerTrips,
  getSuggestedTrips,
  getTripsSince,
  getUpcomingJoinerTrips,
} from "./trips";
import { getRecentJoinerRequests } from "./requests";

const JOINED = `(select count(*) from "trip_members" where "trip_members"."trip_id" = "trips"."id")`;
const PENDING = `(select count(*) from "trip_requests" where "trip_requests"."trip_id" = "trips"."id" and "trip_requests"."status" = 'pending')`;

async function sqlOf(run: () => Promise<unknown>): Promise<string> {
  captured.queries.length = 0;
  await run().catch(() => undefined);
  expect(captured.queries).toHaveLength(1);
  return captured.queries[0].replace(/\s+/g, " ");
}

const viewer = { id: "u1", gender: null };
const cursor = { ts: "2026-11-19T10:00:00.000000", id: "00000000-0000-0000-0000-000000000001" };

const cases: [string, () => Promise<unknown>, boolean][] = [
  ["getFeed anon", () => getFeed({}), false],
  ["getFeed viewer", () => getFeed({ viewer }), false],
  ["getFeed cursor", () => getFeed({ cursor }), false],
  ["getFeed city", () => getFeed({ city: "Lisbon" }), false],
  ["getTripsSince", () => getTripsSince(new Date("2026-11-19T10:00:00Z")), false],
  ["getSuggestedTrips", () => getSuggestedTrips("u1"), false],
  ["getOrganizerTrips", () => getOrganizerTrips("o1"), true],
  ["getOrganizerTripForEdit", () => getOrganizerTripForEdit("t1", "o1"), false],
  ["getOrganizerStats", () => getOrganizerStats("o1"), true],
];

describe("scoped member/request counts in SQL", () => {
  beforeEach(() => {
    captured.queries.length = 0;
  });

  it.each(cases)("%s has no whole-table count subquery", async (_n, run) => {
    const q = await sqlOf(run);
    expect(q).not.toContain("joined_counts");
    expect(q).not.toContain("pending_counts");
    expect(q.toLowerCase()).not.toContain("group by");
  });

  it.each(cases)("%s counts members with a per-trip subquery", async (_n, run) => {
    expect(await sqlOf(run)).toContain(JOINED);
  });

  it.each(cases.filter((c) => c[2]))("%s counts pending requests with a per-trip subquery", async (_n, run) => {
    expect(await sqlOf(run)).toContain(PENDING);
  });

  it("getOrganizerStats filters by organizer_id with a bound parameter", async () => {
    expect(await sqlOf(() => getOrganizerStats("o1"))).toContain(`"trips"."organizer_id" = $`);
  });
});

// Every statement a call issues, in order (getJoinerOverview runs two).
async function sqlsOf(run: () => Promise<unknown>): Promise<string[]> {
  captured.queries.length = 0;
  await run().catch(() => undefined);
  return captured.queries.map((q) => q.replace(/\s+/g, " "));
}

describe("joiner preview and detail SQL", () => {
  it("getUpcomingJoinerTrips excludes cancelled and past trips, orders with a unique tie-break and limits", async () => {
    const q = await sqlOf(() => getUpcomingJoinerTrips("u1", 2));
    expect(q).toMatch(/"trips"\."status" (<>|!=) /);
    expect(q).toContain(`"trips"."departure_date" >= $`);
    expect(q).toContain(`order by "trips"."departure_date" asc, "trips"."id" asc`);
    expect(q).toMatch(/limit \$/);
    expect(q).toContain(`"trip_members"."user_id" = $`);
  });

  it("getRecentJoinerRequests orders newest first with a unique tie-break and limits", async () => {
    const q = await sqlOf(() => getRecentJoinerRequests("u1", 3));
    expect(q).toContain(`order by "trip_requests"."created_at" desc, "trip_requests"."trip_id" desc`);
    expect(q).toMatch(/limit \$/);
    expect(q).toContain(`"trip_requests"."user_id" = $`);
  });

  it("getJoinerTripDetail reads one trip and checks membership with exists", async () => {
    const q = await sqlOf(() => getJoinerTripDetail("t1", "u1"));
    expect(q).toContain(`exists (select 1 from "trip_members"`);
    expect(q).toContain(`"trips"."id" = $`);
    expect(q).toContain(`"trip_members"."trip_id" = "trips"."id"`);
    expect(q).toContain(`"trip_requests"."trip_id" = "trips"."id"`);
  });

  it("getJoinerOverview counts upcoming trips with a filtered count over the join with trips", async () => {
    const qs = await sqlsOf(() => getJoinerOverview("u1"));
    expect(qs).toHaveLength(2);
    const memberQuery = qs.find((q) => q.includes(`from "trip_members"`));
    expect(memberQuery).toBeDefined();
    expect(memberQuery).toContain(`count(*) filter (where`);
    expect(memberQuery).toContain(`join "trips"`);
    expect(memberQuery).toContain(`"trips"."departure_date" >= $`);
    expect(memberQuery).toMatch(/"trips"\."status" (<>|!=) /);
  });
});
