import { PgDialect } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Offset paging in the data layer (listUsers, getOrganizerTripsPage, getJoinerTripsPage, getJoinerRequestsPage,
// listTripPeople) and the feed `size`. The db fake records, per query, its limit, offset and ORDER BY (rendered
// with PgDialect); a query that never calls .limit() is the count query and answers [{ total }]. Rows are
// always empty, so only the paging arguments are checked. Assumed shapes (plan): the *Page functions return
// { items, page, size, total, pages }; listTripPeople returns { pending, members, pendingMeta, membersMeta }.
type Q = { limit?: number; offset?: number; orderBy: string[] };
const seen = vi.hoisted(() => ({ queries: [] as unknown[], total: 0 }));

vi.mock("server-only", () => ({}));
vi.mock("@/db/client", () => {
  const select = () => {
    const q: { limit?: number; offset?: number; orderBy: unknown[] } = { orderBy: [] };
    seen.queries.push(q);
    const p: unknown = new Proxy(function () {}, {
      get(_t, prop) {
        if (prop === "then") {
          const rows = q.limit === undefined ? [{ total: seen.total, count: seen.total, n: seen.total }] : [];
          return (res: (v: unknown) => unknown) => Promise.resolve(rows).then(res);
        }
        if (prop === "limit") return (n: number) => ((q.limit = n), p);
        if (prop === "offset") return (n: number) => ((q.offset = n), p);
        if (prop === "orderBy") return (...o: unknown[]) => ((q.orderBy = o), p);
        return () => p;
      },
      apply: () => p,
    });
    return p;
  };
  return { db: { select } };
});

const { listUsers } = await import("./users");
const { getOrganizerTripsPage, getJoinerTripsPage, getFeed } = await import("./trips");
const { getJoinerRequestsPage, listTripPeople } = await import("./requests");

const dialect = new PgDialect();
const render = (o: unknown) => dialect.sqlToQuery(sql`${o as never}`).sql.replace(/\s+/g, " ");
const rowQueries = (): Q[] =>
  (seen.queries as { limit?: number; offset?: number; orderBy: unknown[] }[])
    .filter((q) => q.limit !== undefined)
    .map((q) => ({ limit: q.limit, offset: q.offset, orderBy: q.orderBy.map(render) }));
const lastRows = () => rowQueries().at(-1)!;

beforeEach(() => {
  seen.queries.length = 0;
  seen.total = 0;
});

describe("listUsers paging", () => {
  it("limit is size and offset follows the page", async () => {
    seen.total = 100;
    const res = await listUsers({ page: 3, size: 15, sort: "asc" });
    expect(lastRows()).toMatchObject({ limit: 15, offset: 30 });
    expect(res).toMatchObject({ page: 3, size: 15, total: 100, pages: 7 });
  });

  it("clamps a page past the end to the last page", async () => {
    seen.total = 25;
    const res = await listUsers({ page: 99, size: 10, sort: "desc" });
    expect(res.page).toBe(3);
    expect(lastRows().offset).toBe(20);
  });

  it("without sort the order is created_at desc, id desc", async () => {
    seen.total = 5;
    await listUsers({ page: 1, size: 10 });
    const order = lastRows().orderBy;
    expect(order).toHaveLength(2);
    expect(order[0]).toMatch(/"created_at" desc/);
    expect(order[1]).toMatch(/"id" desc/);
  });

  it.each(["asc", "desc"] as const)("sort %s orders by first_name, last_name, created_at, then id desc", async (dir) => {
    seen.total = 5;
    await listUsers({ page: 1, size: 10, sort: dir });
    const order = lastRows().orderBy;
    expect(order).toHaveLength(4);
    expect(order[0]).toMatch(new RegExp(`"first_name".*${dir} nulls last$`));
    expect(order[1]).toMatch(new RegExp(`"last_name".*${dir} nulls last$`));
    expect(order[2]).toMatch(/"created_at" desc/);
    expect(order[3]).toMatch(/"id" desc$/);
  });
});

describe("getOrganizerTripsPage", () => {
  it("limit is size, offset follows the page, meta is returned", async () => {
    seen.total = 40;
    const res = await getOrganizerTripsPage("org-1", { page: 2, size: 15 });
    expect(lastRows()).toMatchObject({ limit: 15, offset: 15 });
    expect(res).toMatchObject({ items: [], page: 2, size: 15, total: 40, pages: 3 });
  });

  it("clamps a page past the end", async () => {
    seen.total = 12;
    const res = await getOrganizerTripsPage("org-1", { page: 50, size: 10 });
    expect(res.page).toBe(2);
    expect(lastRows().offset).toBe(10);
  });

  it("orders newest first with id desc as the tie-break", async () => {
    seen.total = 3;
    await getOrganizerTripsPage("org-1", { page: 1, size: 10 });
    const order = lastRows().orderBy;
    expect(order[0]).toMatch(/"created_at" desc/);
    expect(order.at(-1)).toMatch(/"id" desc/);
  });
});

describe("getJoinerTripsPage", () => {
  it("pages with limit and offset and ends the order with the trip id", async () => {
    seen.total = 60;
    const res = await getJoinerTripsPage("u-1", { page: 2, size: 20 });
    expect(lastRows()).toMatchObject({ limit: 20, offset: 20 });
    expect(lastRows().orderBy.at(-1)).toMatch(/"id"/);
    expect(res).toMatchObject({ page: 2, size: 20, total: 60, pages: 3 });
  });
});

describe("getJoinerRequestsPage", () => {
  it("pages with limit and offset and ends the order with trip_id", async () => {
    seen.total = 31;
    const res = await getJoinerRequestsPage("u-1", { page: 4, size: 10 });
    expect(lastRows()).toMatchObject({ limit: 10, offset: 30 });
    expect(lastRows().orderBy.at(-1)).toMatch(/"trip_id"/);
    expect(res).toMatchObject({ page: 4, size: 10, total: 31, pages: 4 });
  });

  it("clamps a page past the end", async () => {
    seen.total = 5;
    const res = await getJoinerRequestsPage("u-1", { page: 9, size: 10 });
    expect(res.page).toBe(1);
    expect(lastRows().offset).toBe(0);
  });
});

describe("listTripPeople paging", () => {
  it("pages pending and members independently, each with a user_id tie-break", async () => {
    seen.total = 200;
    const res = await listTripPeople("t-1", "2026-11-29", {
      pending: { page: 2, size: 15 },
      members: { page: 3, size: 20 },
    });
    const pending = rowQueries().find((q) => q.limit === 15)!;
    const members = rowQueries().find((q) => q.limit === 20)!;
    expect(pending.offset).toBe(15);
    expect(members.offset).toBe(40);
    for (const q of [pending, members]) {
      expect(q.orderBy.length).toBeGreaterThanOrEqual(2);
      expect(q.orderBy.at(-1)).toMatch(/"user_id"/);
    }
    expect(res.pendingMeta).toMatchObject({ page: 2, size: 15, total: 200 });
    expect(res.membersMeta).toMatchObject({ page: 3, size: 20, total: 200 });
    expect(res).toMatchObject({ pending: [], members: [] });
  });
});

describe("getFeed size", () => {
  it("reads size + 1 rows to know whether there is a next page", async () => {
    await getFeed({ size: 15 });
    expect(lastRows().limit).toBe(16);
  });

  it("keeps the (created_at, id) desc order for trips_feed_idx", async () => {
    await getFeed({ size: 10 });
    expect(lastRows().orderBy).toHaveLength(2);
    expect(lastRows().orderBy[0]).toMatch(/"created_at" desc/);
    expect(lastRows().orderBy[1]).toMatch(/"id" desc/);
  });
});
