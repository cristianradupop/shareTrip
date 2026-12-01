import { describe, expect, it } from "vitest";
import { AUDIT_ACTIONS } from "@/shared/audit";
import { RATING_COMMENT_MAX, ratingSchema } from "./validators";

describe("audit vocabulary", () => {
  it("lists trip.rated and trip.rating_deleted", () => {
    expect(AUDIT_ACTIONS).toContain("trip.rated");
    expect(AUDIT_ACTIONS).toContain("trip.rating_deleted");
  });
});

describe("ratingSchema", () => {
  it("exports a 500 character comment limit", () => {
    expect(RATING_COMMENT_MAX).toBe(500);
  });

  it.each([1, 2, 3, 4, 5])("accepts %i stars without a comment", (stars) => {
    expect(ratingSchema.safeParse({ stars }).success).toBe(true);
  });

  it.each([0, 6, 2.5, -1, "3", null, NaN])("rejects stars = %j", (stars) => {
    expect(ratingSchema.safeParse({ stars }).success).toBe(false);
  });

  it("rejects a missing stars field", () => {
    expect(ratingSchema.safeParse({ comment: "hi" }).success).toBe(false);
  });

  it("accepts a comment of exactly 500 characters and rejects 501", () => {
    expect(ratingSchema.safeParse({ stars: 4, comment: "a".repeat(500) }).success).toBe(true);
    expect(ratingSchema.safeParse({ stars: 4, comment: "a".repeat(501) }).success).toBe(false);
  });

  it("trims the comment", () => {
    const r = ratingSchema.safeParse({ stars: 4, comment: "  Great trip  " });
    expect(r.success && r.data.comment).toBe("Great trip");
  });

  it.each(["", "   ", "\n\t "])("turns the whitespace-only comment %j into an empty value (null)", (comment) => {
    const r = ratingSchema.safeParse({ stars: 3, comment });
    expect(r.success).toBe(true);
    expect(r.success && (r.data.comment ?? null)).toBeNull();
  });

  it("counts the 500 limit after trimming", () => {
    expect(ratingSchema.safeParse({ stars: 4, comment: ` ${"a".repeat(500)} ` }).success).toBe(true);
  });
});
