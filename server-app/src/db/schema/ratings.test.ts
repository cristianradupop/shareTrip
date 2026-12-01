import { getTableConfig } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import { organizerRatings } from "./ratings";

const cfg = () => getTableConfig(organizerRatings);
const names = (cols: unknown) => (cols as { name: string }[]).map((c) => c.name);

describe("organizer_ratings table", () => {
  it("is named organizer_ratings with the planned columns", () => {
    expect(cfg().name).toBe("organizer_ratings");
    expect(cfg().columns.map((c) => c.name).sort()).toEqual(
      ["comment", "created_at", "id", "organizer_id", "reviewer_id", "stars", "trip_id"].sort(),
    );
  });

  it("keeps the comment nullable and the stars required", () => {
    const col = (n: string) => cfg().columns.find((c) => c.name === n)!;
    expect(col("comment").notNull).toBe(false);
    expect(col("stars").notNull).toBe(true);
    expect(col("organizer_id").notNull).toBe(true);
  });

  it("has a unique organizer_ratings_trip_reviewer_key on (trip_id, reviewer_id)", () => {
    const asConstraint = cfg().uniqueConstraints.find((u) => u.name === "organizer_ratings_trip_reviewer_key");
    const asIndex = cfg().indexes.find((i) => i.config.name === "organizer_ratings_trip_reviewer_key" && i.config.unique);
    expect(asConstraint ?? asIndex).toBeDefined();
    const cols = asConstraint ? names(asConstraint.columns) : names(asIndex!.config.columns);
    expect(cols).toEqual(["trip_id", "reviewer_id"]);
  });

  it("has the organizer_ratings_stars_check constraint", () => {
    expect(cfg().checks.map((c) => c.name)).toContain("organizer_ratings_stars_check");
  });

  it("has organizer_ratings_organizer_created_idx on (organizer_id, created_at desc, id desc), nulls first", () => {
    const idx = cfg().indexes.find((i) => i.config.name === "organizer_ratings_organizer_created_idx");
    expect(idx).toBeDefined();
    const cols = idx!.config.columns as unknown as { name?: string; sql?: unknown; indexConfig?: { order: string; nulls: string } }[];
    expect(cols).toHaveLength(3);
    expect(cols[0].name).toBe("organizer_id");
    for (const c of cols.slice(1)) expect(c.indexConfig).toMatchObject({ order: "desc", nulls: "first" });
    expect(cols[1].name).toBe("created_at");
    expect(cols[2].name).toBe("id");
  });

  it("cascades on delete to trips and user", () => {
    const refs = cfg().foreignKeys.map((fk) => ({
      from: names(fk.reference().columns),
      onDelete: fk.onDelete,
    }));
    for (const col of ["trip_id", "reviewer_id", "organizer_id"]) {
      expect(refs.find((r) => r.from[0] === col)?.onDelete).toBe("cascade");
    }
  });
});
