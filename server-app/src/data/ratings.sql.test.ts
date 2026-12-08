import { describe, expect, it, vi } from "vitest";

const captured = vi.hoisted(() => ({ queries: [] as string[] }));

vi.mock("server-only", () => ({}));
// Real drizzle query builder, no connection (same approach as trips.sql.test.ts).
vi.mock("@/db/client", async () => {
  const { drizzle } = await import("drizzle-orm/postgres-js");
  const db = drizzle.mock({ logger: { logQuery: (q: string) => void captured.queries.push(q) } });
  return { db };
});

import { getAdminRatingsPage, getOrganizerPage, loadRatingContext } from "./ratings";

const normalized = () => captured.queries.map((q) => q.replace(/\s+/g, " "));

describe("getOrganizerPage SQL", () => {
  it("qualifies the correlated subqueries with their table names", async () => {
    captured.queries.length = 0;
    await getOrganizerPage("u1", { page: 1, size: 10 }).catch(() => undefined);
    const head = normalized().find((q) => q.includes("exists"));
    expect(head).toBeDefined();
    expect(head).toContain(`"trips"."organizer_id" = "user"."id"`);
    expect(head).toContain(`"identity_verifications"."user_id" = "user"."id"`);
    expect(head).toContain(`"organizer_ratings"."organizer_id" = "user"."id"`);
    expect(head).not.toContain(`= "id"`);
  });
});

describe("getOrganizerPage traveler profile SQL", () => {
  it("counts organized and joined finished trips and joins traveler_profiles with qualified columns", async () => {
    captured.queries.length = 0;
    await getOrganizerPage("u1", { page: 1, size: 10 }).catch(() => undefined);
    const head = normalized().find((q) => q.includes("exists"));
    expect(head).toBeDefined();
    expect(head).toContain(`"trips"."organizer_id" = "user"."id"`);
    expect(head).toContain(`"trip_members"."user_id" = "user"."id"`);
    expect(head).toContain(`coalesce("trips"."return_date", "trips"."departure_date") <`);
    expect(head).toContain(`"traveler_profiles"."user_id" = "user"."id"`);
    // The organizer's own seat never counts as a joined trip, and cancelled trips count nowhere.
    expect(head).toContain(`"trips"."organizer_id" <> "user"."id"`);
    expect(head).toContain(`"trips"."status" <> 'cancelled'`);
    expect(head).not.toContain(`= "id"`);
  });
});

describe("loadRatingContext SQL", () => {
  it("qualifies the membership and already-rated subqueries with their table names", async () => {
    captured.queries.length = 0;
    await loadRatingContext("t1", "u1").catch(() => undefined);
    const q = normalized().find((s) => s.includes("exists"));
    expect(q).toBeDefined();
    expect(q).toContain(`"organizer_ratings"."trip_id" = "trips"."id"`);
    expect(q).toContain(`"trip_members"."trip_id" = "trips"."id"`);
    expect(q).not.toContain(`= "id"`);
  });
});

describe("getAdminRatingsPage SQL", () => {
  it("orders newest first with the id as tie-break and pages with limit/offset", async () => {
    captured.queries.length = 0;
    await getAdminRatingsPage({ page: 1, size: 10 }).catch(() => undefined);
    const qs = captured.queries.map((q) => q.replace(/\s+/g, " "));
    const rows = qs.find((q) => q.includes("order by"));
    expect(rows).toContain(`order by "organizer_ratings"."created_at" desc, "organizer_ratings"."id" desc`);
    expect(rows).toMatch(/limit \$/);
  });
});
