import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { textKeyOrder } = await import("./sort-order");
const { user } = await import("@/db/schema");
const render = (o: unknown) => new PgDialect().sqlToQuery(o as never);

describe("textKeyOrder", () => {
  it.each(["asc", "desc"] as const)("renders a lowercased trimmed key, %s, nulls last", (dir) => {
    const { sql } = render(textKeyOrder(user.firstName, dir));
    const s = sql.replace(/\s+/g, " ");
    expect(s).toContain("lower(trim(");
    expect(s).toContain("nullif(");
    expect(s).toContain("''");
    expect(s).toContain('"first_name"');
    expect(s.endsWith(`${dir} nulls last`)).toBe(true);
  });

  it("binds no parameters", () => {
    expect(render(textKeyOrder(user.lastName, "desc")).params).toEqual([]);
  });
});
