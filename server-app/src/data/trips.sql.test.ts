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
  getActiveCities,
  getFeed,
  getJoinerOverview,
  getJoinerTripDetail,
  getJoinerTripsPage,
  getOrganizerNextTrip,
  getOrganizerPendingRequests,
  getOrganizerStats,
  getOrganizerTripForEdit,
  getOrganizerTrips,
  getSuggestedTrips,
  getTripParticipants,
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

  it("getJoinerOverview counts upcoming trips with a filtered count over the user's trips", async () => {
    const qs = await sqlsOf(() => getJoinerOverview("u1"));
    expect(qs).toHaveLength(2);
    // Organized or joined trips, read from "trips" alone (specs/my-trips-organized): the filter's columns are unqualified there.
    const tripQuery = qs.find((q) => q.includes(`from "trips"`));
    expect(tripQuery).toBeDefined();
    expect(tripQuery).toContain(`count(*) filter (where`);
    expect(tripQuery).toMatch(/"(trips"\.")?departure_date" >= \$/);
    expect(tripQuery).toMatch(/"(trips"\.")?status" (<>|!=) /);
  });
});

// ---------------- Organizer ratings (specs/organizer-ratings) ----------------

const RATING_JOIN = `"organizer_ratings"."organizer_id" = "trips"."organizer_id"`;

describe("organizer rating summary in existing reads", () => {
  const readCases: [string, () => Promise<unknown>][] = [
    ["getFeed anon", () => getFeed({})],
    ["getFeed viewer", () => getFeed({ viewer })],
    ["getFeed cursor", () => getFeed({ cursor })],
    ["getTripsSince", () => getTripsSince(new Date("2026-11-19T10:00:00Z"))],
    ["getSuggestedTrips", () => getSuggestedTrips("u1")],
    ["getJoinerTripDetail", () => getJoinerTripDetail("t1", "u1")],
    ["getRecentJoinerRequests", () => getRecentJoinerRequests("u1", 3)],
  ];

  it.each(readCases)("%s selects the summary with correlated subqueries on the trip's organizer", async (_n, run) => {
    const q = await sqlOf(run);
    expect(q).toContain(RATING_JOIN);
    expect(q).toContain(`from "organizer_ratings"`);
    expect(q.toLowerCase()).not.toContain("group by");
  });

  it("getFeed still has no group by and one statement", async () => {
    expect(await sqlOf(() => getFeed({}))).not.toMatch(/group by/i);
  });
});

describe("joiner trip lists select the organizer id and rating summary", () => {
  const listCases: [string, () => Promise<unknown>][] = [
    ["getUpcomingJoinerTrips", () => getUpcomingJoinerTrips("u1", 2)],
    ["getJoinerTripsPage", () => getJoinerTripsPage("u1", { page: 1, size: 10 })],
    ["getJoinerTripsPage past", () => getJoinerTripsPage("u1", { page: 1, size: 10 }, "past")],
  ];

  it.each(listCases)("%s selects trips.organizer_id and the correlated rating subqueries", async (_n, run) => {
    const qs = await sqlsOf(run);
    const rows = qs.find((q) => q.includes("order by"));
    expect(rows).toBeDefined();
    expect(rows!.split(` from "trip_members"`)[0]).toContain(`"trips"."organizer_id"`);
    expect(rows).toContain(RATING_JOIN);
    expect(rows).toContain(`from "organizer_ratings"`);
    expect(rows!.toLowerCase()).not.toContain("group by");
  });
});

describe("joiner past trips and own rating SQL", () => {
  it("getJoinerTripsPage(..., 'past') filters finished, not cancelled trips in every statement", async () => {
    const qs = await sqlsOf(() => getJoinerTripsPage("u1", { page: 1, size: 10 }, "past"));
    expect(qs.length).toBeGreaterThanOrEqual(1);
    for (const q of qs) {
      expect(q).toContain(`"trips"."departure_date" < $`);
      expect(q).toMatch(/"trips"\."status" (<>|!=) /);
    }
    expect(qs.some((q) => q.includes(`from "trips"`) && q.includes("count(*)"))).toBe(true);
  });

  it("orders past trips newest first with the trip id as tie-break", async () => {
    const qs = await sqlsOf(() => getJoinerTripsPage("u1", { page: 1, size: 10 }, "past"));
    const rows = qs.find((q) => q.includes("order by"));
    expect(rows).toBeDefined();
    expect(rows).toContain(`order by "trips"."departure_date" desc, "trips"."id" desc`);
  });

  it("without `when`, getJoinerTripsPage keeps its order and has no finished filter", async () => {
    const qs = await sqlsOf(() => getJoinerTripsPage("u1", { page: 1, size: 10 }));
    expect(qs.join(" ")).not.toContain(`coalesce("trips"."return_date"`);
    expect(qs.find((q) => q.includes("order by"))).toContain(`order by "trips"."departure_date" asc, "trips"."id" asc`);
  });

  it("getJoinerTripDetail left-joins the viewer's own rating on (trip_id, reviewer_id)", async () => {
    const q = await sqlOf(() => getJoinerTripDetail("t1", "u1"));
    expect(q).toContain(`left join "organizer_ratings"`);
    expect(q).toContain(`"organizer_ratings"."trip_id" = "trips"."id"`);
    expect(q).toContain(`"organizer_ratings"."reviewer_id" = $`);
  });
});

describe("joiner trip lists carry the joiner's own rating (review entry on the card)", () => {
  it.each([
    ["getUpcomingJoinerTrips", () => getUpcomingJoinerTrips("u1", 2)],
    ["getJoinerTripsPage", () => getJoinerTripsPage("u1", { page: 1, size: 10 })],
    ["getJoinerTripsPage past", () => getJoinerTripsPage("u1", { page: 1, size: 10 }, "past")],
  ] as [string, () => Promise<unknown>][])("%s left-joins the joiner's rating on (trip, reviewer)", async (_n, run) => {
    const rows = (await sqlsOf(run)).find((q) => q.includes("order by"))!;
    expect(rows).toContain(`left join "organizer_ratings" on ("organizer_ratings"."trip_id" = "trips"."id" and "organizer_ratings"."reviewer_id" = $`);
    expect(rows.split(` from "trip_members"`)[0]).toContain(`"organizer_ratings"."stars"`);
  });

  it("the count query of the paged list does not join ratings (no duplicate counting)", async () => {
    const qs = await sqlsOf(() => getJoinerTripsPage("u1", { page: 1, size: 10 }));
    const countQ = qs.find((q) => q.startsWith("select count"))!;
    expect(countQ).not.toContain("organizer_ratings");
  });
});

describe("joiner trip lists select the trip cover", () => {
  it.each([
    ["getUpcomingJoinerTrips", () => getUpcomingJoinerTrips("u1", 2)],
    ["getJoinerTripsPage", () => getJoinerTripsPage("u1", { page: 1, size: 10 })],
  ] as [string, () => Promise<unknown>][])("%s selects trips.photo_url", async (_n, run) => {
    const rows = (await sqlsOf(run)).find((q) => q.includes("order by"))!;
    expect(rows.split(` from "trip_members"`)[0]).toContain(`"trips"."photo_url"`);
  });
});

// ---------------- Organizer dashboard (specs/organizer-dashboard) ----------------

describe("organizer dashboard SQL", () => {
  it("getOrganizerStats adds filtered active/open/seat aggregates in the same statement", async () => {
    const q = await sqlOf(() => getOrganizerStats("o1"));
    expect(q).toContain(`"trips"."status" in ('active', 'full') and "trips"."departure_date" >= $`);
    expect(q).toContain(`filter (where "status" = 'active' and "departure_date" >= $`);
    expect(q).toContain(`sum("max_travelers") filter (where`);
    // The organizer takes a seat: taken = joined + 1, open = a seat left.
    expect(q).toContain(`sum(${JOINED} + 1) filter (where`);
    expect(q).toContain(`and ${JOINED} + 1 < "max_travelers")`);
  });

  it("getOrganizerNextTrip picks the nearest upcoming, not cancelled trip of the organizer", async () => {
    const q = await sqlOf(() => getOrganizerNextTrip("o1"));
    expect(q).toContain(`"trips"."organizer_id" = $`);
    expect(q).toMatch(/"trips"\."status" (<>|!=) \$/);
    expect(q).toContain(`"trips"."departure_date" >= $`);
    expect(q).toContain(`order by "trips"."departure_date" asc, "trips"."id" asc limit $`);
  });

  it("getOrganizerPendingRequests is one query scoped to the organizer's open trips with pending requests", async () => {
    const q = await sqlOf(() => getOrganizerPendingRequests("o1", 3));
    expect(q).toContain(`from "trip_requests"`);
    expect(q).toContain(`inner join "trips" on "trips"."id" = "trip_requests"."trip_id"`);
    expect(q).toContain(`inner join "user" on "user"."id" = "trip_requests"."user_id"`);
    expect(q).toContain(`"trips"."organizer_id" = $`);
    expect(q).toContain(`"trip_requests"."status" = $`);
    expect(q).toMatch(/"trips"\."status" (<>|!=) /);
    expect(q).toContain(`"trips"."departure_date" >= $`);
    expect(q).toContain(`order by "trip_requests"."created_at" desc`);
    expect(q).toMatch(/limit \$/);
  });

  it("getOrganizerPendingRequests correlates verified on the joined user", async () => {
    const q = await sqlOf(() => getOrganizerPendingRequests("o1", 3));
    expect(q).toContain(`from "identity_verifications"`);
    expect(q).toContain(`"identity_verifications"."user_id" = "user"."id"`);
  });
});

// ---------------- Feed filters (specs/feed-filters) ----------------

describe("feed filters in SQL", () => {
  const month = { first: "2026-12-01", last: "2026-12-31" };
  const OVERLAP_START = `"trips"."departure_date" <= $`;
  const OVERLAP_END = `coalesce("trips"."return_date", "trips"."departure_date") >= $`;

  it.each([
    ["getFeed", () => getFeed({ month })],
    ["getTripsSince", () => getTripsSince(new Date("2026-11-19T10:00:00Z"), { month })],
  ])("%s renders the month as a date-range overlap", async (_n, run) => {
    const q = await sqlOf(run);
    expect(q).toContain(OVERLAP_START);
    expect(q).toContain(OVERLAP_END);
  });

  it.each([
    ["getFeed", () => getFeed({ country: "Portugal" })],
    ["getTripsSince", () => getTripsSince(new Date("2026-11-19T10:00:00Z"), { country: "Portugal" })],
  ])("%s matches the country case-insensitively", async (_n, run) => {
    expect(await sqlOf(run)).toContain(`lower("trips"."destination_country") = lower($`);
  });

  it("matches the city with lower(...) = lower($)", async () => {
    expect(await sqlOf(() => getFeed({ city: "Lisbon" }))).toContain(`lower("trips"."destination_city") = lower($`);
  });

  it("adds no filter conditions without filters", async () => {
    const q = await sqlOf(() => getFeed({}));
    expect(q).not.toContain(OVERLAP_START);
    expect(q).not.toContain(`lower("trips"."destination_country")`);
  });

  it("counts the matches only on a filtered first page, in the same statement", async () => {
    expect(await sqlOf(() => getFeed({ country: "Portugal" }))).toContain("count(*) over ()");
    expect(await sqlOf(() => getFeed({ country: "Portugal", cursor }))).not.toContain("count(*) over ()");
    // The unfiltered landing feed keeps its short ordered index scan.
    expect(await sqlOf(() => getFeed({}))).not.toContain("count(*) over ()");
  });

  it("getActiveCities groups distinct city + country pairs in one statement", async () => {
    const q = await sqlOf(() => getActiveCities());
    expect(q).toContain(`min("destination_country")`);
    expect(q).toContain(`group by lower("trips"."destination_city"), lower("trips"."destination_country")`);
  });
});

describe("getTripParticipants SQL", () => {
  it("is one statement, correlated and filtered by qualified columns, ordered and capped", async () => {
    const q = await sqlOf(() => getTripParticipants("t1", "o1"));
    expect(q).toContain(`"identity_verifications"."user_id" = "user"."id"`);
    expect(q).toContain(`"traveler_profiles"."user_id" = "user"."id"`);
    expect(q).toContain(`"trip_members"."trip_id" = $`);
    expect(q).toContain(`"trip_members"."user_id" <> $`);
    expect(q).toContain(`order by "trip_members"."joined_at" asc, "trip_members"."user_id" asc`);
    expect(q).toContain("limit $");
  });

  it("has no unqualified self-correlation and selects no private column", async () => {
    const q = await sqlOf(() => getTripParticipants("t1", "o1"));
    expect(q).not.toContain(`= "id"`);
    for (const c of ["email", "phone", "address", "birth_date", "gender"]) expect(q).not.toContain(`"${c}"`);
  });
});
