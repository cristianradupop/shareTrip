import { describe, expect, it, vi } from "vitest";

const captured = vi.hoisted(() => ({ queries: [] as string[] }));

vi.mock("server-only", () => ({}));
// Real drizzle query builder, no connection (same approach as ratings.sql.test.ts).
vi.mock("@/db/client", async () => {
  const { drizzle } = await import("drizzle-orm/postgres-js");
  const db = drizzle.mock({ logger: { logQuery: (q: string) => void captured.queries.push(q) } });
  return { db };
});

import { getJoinerOverview, getJoinerTripsPage, getUpcomingJoinerTrips } from "./trips";

const run = async (call: () => Promise<unknown>) => {
  captured.queries.length = 0;
  await call().catch(() => undefined);
  return captured.queries.map((q) => q.replace(/\s+/g, " "));
};

// "My trips" = trips I organize, or trips I joined. The organizer is never a trip_members row.
const expectOrganizerOrMember = (q: string | undefined) => {
  expect(q).toBeDefined();
  expect(q).toMatch(/from "trips"/);
  expect(q).not.toMatch(/from "trip_members" inner join "trips"/);
  // An index-friendly IN over a UNION ALL (no OR across tables): members by trip_members_user_idx, organized trips by trips_organizer_idx.
  expect(q).toMatch(/"trips"."id" in \(select "trip_members"."trip_id" from "trip_members" where "trip_members"."user_id" = \$\d+ union all select "t"."id" from "trips" "t" where "t"."organizer_id" = \$\d+\)/);
  expect(q).not.toMatch(/ or exists/);
  expect(q).not.toContain(`= "id"`);
};

describe("joiner trip lists include organized trips", () => {
  it("getJoinerTripsPage: page rows and count both read organizer-or-member, with a role field", async () => {
    const qs = await run(() => getJoinerTripsPage("u1", { page: 1, size: 10 }));
    const rows = qs.find((q) => q.includes("order by"));
    const total = qs.find((q) => q.includes("count("));
    expectOrganizerOrMember(rows);
    expectOrganizerOrMember(total);
    expect(rows).toMatch(/case when "trips"."organizer_id" = \$\d+ then 'organizer' else 'member' end/);
  });

  it("getJoinerTripsPage past: still organizer-or-member, not cancelled, departed", async () => {
    const qs = await run(() => getJoinerTripsPage("u1", { page: 1, size: 10 }, "past"));
    const rows = qs.find((q) => q.includes("order by"));
    expectOrganizerOrMember(rows);
    expect(rows).toContain(`"trips"."status" <> $`);
    expect(rows).toContain(`"trips"."departure_date" < $`);
  });

  it("getUpcomingJoinerTrips reads organizer-or-member", async () => {
    const qs = await run(() => getUpcomingJoinerTrips("u1", 2));
    expectOrganizerOrMember(qs.find((q) => q.includes("order by")));
  });

  it("getJoinerOverview counts organizer-or-member trips", async () => {
    const qs = await run(() => getJoinerOverview("u1"));
    expectOrganizerOrMember(qs.find((q) => q.includes("filter (where") && q.includes(`from "trips"`)));
  });
});
