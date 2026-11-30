import { PgDialect } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { adminSession, reset, state } from "../helpers";

// Real listUsers, with a db that records the WHERE clause and the OFFSET.
const seen = vi.hoisted(() => ({
  where: undefined as unknown,
  offset: undefined as number | undefined,
  limit: undefined as number | undefined,
  orderBy: [] as unknown[],
  total: 0,
  extra: {} as Record<string, unknown>,
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth", async () => (await import("../helpers")).authModule());
vi.mock("@/db/client", () => {
  const rows = (): unknown => {
    const p: unknown = new Proxy(function () {}, {
      get(_t, prop) {
        if (prop === "then") return (res: (v: unknown) => unknown) => Promise.resolve([{ total: seen.total, createdAt: new Date(0), ...seen.extra }]).then(res);
        if (prop === "where") return (w: unknown) => ((seen.where = w), p);
        if (prop === "offset") return (n: number) => ((seen.offset = n), p);
        if (prop === "limit") return (n: number) => ((seen.limit = n), p);
        if (prop === "orderBy") return (...o: unknown[]) => ((seen.orderBy = o), p);
        return () => p;
      },
      apply: () => p,
    });
    return p;
  };
  return { db: { select: rows } };
});

const adminUsers = await import("../../app/api/admin/users/route");
const list = (qs: string) =>
  (adminUsers.GET as (r: Request) => Promise<Response>)(
    new Request(`http://app.test/api/admin/users?${qs}`, { headers: { cookie: "better-auth.session_token=x" } }),
  );

beforeEach(() => {
  reset();
  state.session = adminSession();
  seen.where = undefined;
  seen.offset = undefined;
  seen.limit = undefined;
  seen.orderBy = [];
  seen.total = 0;
  seen.extra = {};
});

describe("GET /api/admin/users paging", () => {
  it("defaults to 10 rows from offset 0", async () => {
    seen.total = 25;
    await list("");
    expect(seen.limit).toBe(10);
    expect(seen.offset).toBe(0);
  });

  it("uses size and page for limit and offset", async () => {
    seen.total = 100;
    await list("page=3&size=15");
    expect(seen.limit).toBe(15);
    expect(seen.offset).toBe(30);
  });

  it.each(["7", "abc", "51", "0"])("falls back to 10 rows for size=%s", async (size) => {
    seen.total = 100;
    await list(`size=${size}`);
    expect(seen.limit).toBe(10);
  });

  it("never asks for more than 50 rows", async () => {
    seen.total = 1000;
    await list("size=50");
    expect(seen.limit).toBe(50);
  });

  it("clamps a page past the end to the last page", async () => {
    seen.total = 25;
    await list("page=99&size=10");
    expect(seen.offset).toBe(20);
  });

  it("answers with the page meta", async () => {
    seen.total = 25;
    const body = await (await list("page=2&size=10")).json();
    expect(body).toMatchObject({ page: 2, size: 10, total: 25, pages: 3 });
    expect(Array.isArray(body.users)).toBe(true);
  });
});

describe("GET /api/admin/users verification", () => {
  it("gives every user a verification key, null when there is no document, and no image path or hash", async () => {
    seen.total = 1;
    const body = await (await list("")).json();
    expect(body.users[0]).toHaveProperty("verification", null);
    expect(JSON.stringify(body)).not.toMatch(/imagePath|docHash|doc_hash/);
  });

  it("a future expiry is verified, with type and expiry", async () => {
    seen.total = 1;
    seen.extra = { docType: "passport", docExpiresOn: "2999-12-31", imagePath: "private.jpg", docHash: "h" };
    const body = await (await list("")).json();
    expect(body.users[0].verification).toEqual({ status: "verified", docType: "passport", expiresOn: "2999-12-31" });
    expect(JSON.stringify(body)).not.toMatch(/private\.jpg|imagePath|docHash|"h"/);
  });

  it("a past expiry is expired", async () => {
    seen.total = 1;
    seen.extra = { docType: "id_card", docExpiresOn: "2000-01-01" };
    const body = await (await list("")).json();
    expect(body.users[0].verification).toEqual({ status: "expired", docType: "id_card", expiresOn: "2000-01-01" });
  });
});

describe("GET /api/admin/users query hardening", () => {
  it("clamps a huge page to at most 10000", async () => {
    await list("page=99999999999");
    expect(seen.offset).toBeLessThanOrEqual(9999 * 10);
    expect(Number.isSafeInteger(seen.offset)).toBe(true);
  });

  it("escapes % and _ in q before the ILIKE", async () => {
    await list(`q=${encodeURIComponent("50%_off")}`);
    const { params } = new PgDialect().sqlToQuery(seen.where as never);
    expect(params).toContain("%50\\%\\_off%");
    expect(params).not.toContain("%50%_off%");
  });
});

describe("GET /api/admin/users sort", () => {
  const order = () => seen.orderBy.map((o) => new PgDialect().sqlToQuery(o as never).sql.replace(/\s+/g, " "));

  it.each(["asc", "desc"])("sort=%s is accepted and orders by first name first", async (dir) => {
    seen.total = 5;
    const res = await list(`sort=${dir}`);
    expect(res.status).toBe(200);
    expect(order()[0]).toMatch(new RegExp(`"first_name".*${dir} nulls last`));
  });

  it.each(["x", "ASC", ""])("sort=%j is ignored: 200 and newest first", async (v) => {
    seen.total = 5;
    const res = await list(`sort=${v}`);
    expect(res.status).toBe(200);
    expect(order()[0]).toMatch(/"created_at" desc/);
  });
});
