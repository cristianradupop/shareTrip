import { getTableConfig, PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import { trips } from "./trips";

const indexes = () => getTableConfig(trips).indexes;
const find = (name: string) => indexes().find((i) => i.config.name === name);

describe("trips indexes", () => {
  it("defines the partial feed index trips_feed_idx", () => {
    const idx = find("trips_feed_idx");
    expect(idx).toBeDefined();
    expect(idx!.config.where).toBeDefined();
  });

  it("limits trips_feed_idx to status in ('active','full')", () => {
    const where = find("trips_feed_idx")!.config.where!;
    const { sql: rendered } = new PgDialect().sqlToQuery(where);
    expect(rendered).toContain("in ('active','full')");
  });

  it("orders trips_feed_idx by created_at then id, both DESC NULLS FIRST", () => {
    const cols = find("trips_feed_idx")!.config.columns as unknown as {
      name: string;
      indexConfig: { order: string; nulls: string };
    }[];
    expect(cols.map((c) => c.name)).toEqual(["created_at", "id"]);
    for (const c of cols) expect(c.indexConfig).toMatchObject({ order: "desc", nulls: "first" });
  });

  it("keeps trips_created_at_idx", () => {
    expect(find("trips_created_at_idx")).toBeDefined();
  });
});
