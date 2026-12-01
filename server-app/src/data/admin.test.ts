import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";

// "full" is derived (nothing writes trips.status = 'full'). The fake db records what listAllTrips passes to
// .select() and .where(); both are rendered to SQL with PgDialect.
const seen = vi.hoisted(() => ({
  selects: [] as unknown[],
  wheres: [] as unknown[],
  limit: undefined as number | undefined,
  offset: undefined as number | undefined,
  orderBy: [] as unknown[],
  total: 0,
}));

vi.mock("server-only", () => ({}));
vi.mock("@/db/client", () => {
  const select = (fields: unknown) => {
    const n = seen.selects.push(fields);
    const p: unknown = new Proxy(function () {}, {
      get(_t, prop) {
        // 1st select = count, 2nd = rows (none, so no mapping is needed)
        if (prop === "then") return (res: (v: unknown) => unknown) => Promise.resolve(n === 1 ? [{ total: seen.total }] : []).then(res);
        if (prop === "where") return (w: unknown) => (seen.wheres.push(w), p);
        if (prop === "limit") return (v: number) => ((seen.limit = v), p);
        if (prop === "offset") return (v: number) => ((seen.offset = v), p);
        if (prop === "orderBy") return (...o: unknown[]) => ((seen.orderBy = o), p);
        return () => p;
      },
      apply: () => p,
    });
    return p;
  };
  return { db: { select } };
});

const { listAllTrips } = await import("./admin");
const render = (x: unknown) => new PgDialect().sqlToQuery(x as never);
const squash = (s: string) => s.replace(/\s+/g, " ");

beforeEach(() => {
  seen.selects.length = 0;
  seen.wheres.length = 0;
  seen.limit = seen.offset = undefined;
  seen.orderBy = [];
  seen.total = 0;
});

describe("listAllTrips paging", () => {
  // The re-query for a page past the end is a third select, which this fake answers with no rows.
  it("limit is size, offset follows the page, and the meta is returned", async () => {
    seen.total = 100;
    const res = await listAllTrips({ page: 3, size: 15 });
    expect(seen.limit).toBe(15);
    expect(seen.offset).toBe(30);
    expect(res).toMatchObject({ page: 3, size: 15, total: 100, pages: 7 });
    expect(res).not.toHaveProperty("pageSize");
  });

  it("clamps a page past the end to the last page", async () => {
    seen.total = 25;
    const res = await listAllTrips({ page: 99, size: 10 });
    expect(res.page).toBe(3);
    expect(seen.offset).toBe(20);
  });

  it("orders by created_at desc then id desc", async () => {
    seen.total = 5;
    await listAllTrips({ page: 1, size: 10 });
    const d = new PgDialect();
    const order = seen.orderBy.map((o) => d.sqlToQuery(o as never).sql);
    expect(order[0]).toMatch(/"created_at" desc/);
    expect(order.at(-1)).toMatch(/"id" desc/);
  });
});

describe("listAllTrips sort", () => {
  const orderOf = () => seen.orderBy.map((o) => squash(render(o).sql));

  it.each(["asc", "desc"] as const)("sort %s orders by destination_city, destination_country, created_at, then id desc", async (dir) => {
    seen.total = 5;
    await listAllTrips({ page: 1, size: 10, sort: dir });
    const order = orderOf();
    expect(order).toHaveLength(4);
    expect(order[0]).toMatch(new RegExp(`"destination_city".*${dir} nulls last$`));
    expect(order[1]).toMatch(new RegExp(`"destination_country".*${dir} nulls last$`));
    expect(order[2]).toMatch(/"created_at" desc/);
    expect(order[3]).toMatch(/"id" desc$/);
  });

  it("without sort the order stays created_at desc, id desc", async () => {
    seen.total = 5;
    await listAllTrips({ page: 1, size: 10 });
    const order = orderOf();
    expect(order).toHaveLength(2);
    expect(order[0]).toMatch(/"created_at" desc/);
    expect(order[1]).toMatch(/"id" desc/);
  });
});

describe("derived trip status in listAllTrips", () => {
  it("status=full filters on cancelled-excluded (stored 'full' OR members + 1 >= max_travelers)", async () => {
    await listAllTrips({ status: "full", page: 1, size: 10 });
    const { sql, params } = render(seen.wheres[0]);
    const s = squash(sql);
    expect(s).toContain(`"trips"."status" <> 'cancelled'`);
    expect(s).toContain(`"trips"."status" = 'full'`);
    expect(s).toMatch(/select count\(\*\) from "trip_members" where "trip_members"\."trip_id" = "trips"\."id"\) \+ 1 >= "trips"\."max_travelers"/);
    expect(s).toMatch(/ or /);
    expect(params).toContain("full");
  });

  it("the returned status column checks cancelled first, then full, else active", async () => {
    await listAllTrips({ page: 1, size: 10 });
    const { status } = seen.selects[1] as { status: unknown };
    const s = squash(render(status).sql);
    const cancelled = s.indexOf(`then 'cancelled'`);
    const full = s.indexOf(`then 'full'`);
    expect(cancelled).toBeGreaterThan(-1);
    expect(full).toBeGreaterThan(cancelled);
    expect(s).toContain(`else 'active'`);
    expect(s).toContain(`+ 1 >= "trips"."max_travelers"`);
  });

  it("no status and no q means no WHERE clause", async () => {
    await listAllTrips({ page: 1, size: 10 });
    expect(seen.wheres[0]).toBeUndefined();
  });
});
