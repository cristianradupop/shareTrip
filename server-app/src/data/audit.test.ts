import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";

// listEvents against a db fake that records the arguments of .where(), .orderBy() and .limit(), which are
// rendered to SQL with PgDialect. The rows it returns are canned, so the mapping is checked as well.
const seen = vi.hoisted(() => ({
  where: undefined as unknown,
  orderBy: [] as unknown[],
  limit: undefined as number | undefined,
  offset: undefined as number | undefined,
  rows: [] as unknown[],
  total: 0,
}));

vi.mock("server-only", () => ({}));
vi.mock("@/db/client", () => {
  // Each select() is its own chain: the one that never calls .limit() is the count query.
  const select = () => {
    let limited = false;
    const p: unknown = new Proxy(function () {}, {
      get(_t, prop) {
        if (prop === "then") return (res: (v: unknown) => unknown) => Promise.resolve(limited ? seen.rows : [{ total: seen.total }]).then(res);
        if (prop === "where") return (w: unknown) => ((seen.where = w), p);
        if (prop === "orderBy") return (...o: unknown[]) => ((seen.orderBy = o), p);
        if (prop === "limit") return (n: number) => ((limited = true), (seen.limit = n), p);
        if (prop === "offset") return (n: number) => ((seen.offset = n), p);
        return () => p;
      },
      apply: () => p,
    });
    return p;
  };
  return { db: { select } };
});

const { listEvents } = await import("./audit");
const dialect = new PgDialect();
const sqlOf = (x: unknown) => dialect.sqlToQuery(x as never);

beforeEach(() => {
  seen.where = undefined;
  seen.orderBy = [];
  seen.limit = undefined;
  seen.rows = [];
  seen.offset = undefined;
  seen.total = 0;
});

const P = { page: 1, size: 10 } as const;

describe("listEvents", () => {
  it.each([
    ["account", "category", "account"],
    ["activity", "category", "trip"],
    ["audit", "actor_role", "admin"],
  ] as const)("view %s filters on %s = %s", async (view, column, value) => {
    await listEvents(view, P);
    const { sql, params } = sqlOf(seen.where);
    expect(sql).toContain(`"${column}"`);
    expect(params).toEqual([value]);
  });

  it("asks for `size` rows, newest first with id as the tie-breaker", async () => {
    seen.total = 1000;
    await listEvents("account", { page: 1, size: 15 });
    expect(seen.limit).toBe(15);
    expect(seen.offset).toBe(0);
    const order = seen.orderBy.map((o) => sqlOf(o).sql);
    expect(order).toHaveLength(2);
    expect(order[0]).toMatch(/"created_at" desc/);
    expect(order[1]).toMatch(/"id" desc/);
  });

  it.each(["asc", "desc"] as const)("sort %s orders by subject_label, subject_id asc, created_at desc, id desc", async (dir) => {
    seen.total = 5;
    await listEvents("audit", { page: 1, size: 10, sort: dir });
    const order = seen.orderBy.map((o) => sqlOf(o).sql.replace(/\s+/g, " "));
    expect(order).toHaveLength(4);
    expect(order[0]).toMatch(new RegExp(`"subject_label".*${dir} nulls last$`));
    expect(order[1]).toMatch(/"subject_id"( asc)?$/);
    expect(order[2]).toMatch(/"created_at" desc/);
    expect(order[3]).toMatch(/"id" desc$/);
  });

  it("is not capped at 300: page 31 of size 10 reads offset 300", async () => {
    seen.total = 5000;
    await listEvents("audit", { page: 31, size: 10 });
    expect(seen.offset).toBe(300);
  });

  it("returns the page meta next to the events", async () => {
    seen.total = 25;
    const res = await listEvents("activity", { page: 2, size: 10 });
    expect(res).toMatchObject({ events: [], page: 2, size: 10, total: 25, pages: 3 });
  });

  it("clamps a page past the end to the last page", async () => {
    seen.total = 25;
    const res = await listEvents("activity", { page: 99, size: 10 });
    expect(res.page).toBe(3);
    expect(seen.offset).toBe(20);
  });

  it("maps a row to the shared AuditEventRow shape", async () => {
    seen.rows = [
      {
        exists: false,
        e: {
          id: "e1",
          createdAt: new Date("2026-11-19T10:00:00Z"),
          category: "account",
          action: "account.banned",
          actorId: "admin-1",
          actorName: "Ada Admin",
          actorRole: "admin",
          subjectType: "user",
          subjectId: "u2",
          subjectLabel: "Old Name",
          subjectEmail: "u2@test.dev",
          relatedId: null,
          relatedLabel: null,
          changedFields: [],
          reason: "Spam",
          newRole: null,
          autoDeclined: null,
        },
      },
    ];
    seen.total = 1;
    const {
      events: [row],
    } = await listEvents("audit", P);
    expect(row).toMatchObject({
      id: "e1",
      createdAt: "2026-11-19T10:00:00.000Z",
      category: "account",
      action: "account.banned",
      actor: { id: "admin-1", name: "Ada Admin", role: "admin" },
      subject: { type: "user", id: "u2", label: "Old Name", email: "u2@test.dev", exists: false },
      related: null,
      reason: "Spam",
    });
  });
});
