import { describe, expect, it } from "vitest";
import { newOrganizerCopy, ratingLabel } from "./rating";

// Assumed: ratingLabel takes an OrganizerRatingSummary { averageRating, count }.
describe("ratingLabel", () => {
  it("formats the average with one decimal and the count", () => {
    expect(ratingLabel({ averageRating: 4.8, count: 12 })).toBe("★ 4.8 (12)");
  });
  it("shows 5 as 5.0 with a count of 1", () => {
    expect(ratingLabel({ averageRating: 5, count: 1 })).toBe("★ 5.0 (1)");
  });
  it("rounds to one decimal", () => {
    expect(ratingLabel({ averageRating: 4.26, count: 3 })).toBe("★ 4.3 (3)");
  });
  it("says New organizer when the count is 0", () => {
    expect(ratingLabel({ averageRating: null, count: 0 })).toBe("New organizer");
  });
});

describe("newOrganizerCopy", () => {
  it("speaks to a visitor about the organizer by first name", () => {
    expect(newOrganizerCopy("Ana", false)).toEqual({
      message: "Every great journey starts with a first step. Ana's first trip is just around the corner.",
      ctaLabel: "Explore open trips",
      ctaHref: "/",
    });
  });
  it("speaks to the organizer themself", () => {
    expect(newOrganizerCopy("Ana", true)).toEqual({
      message: "Your first adventure is waiting.",
      ctaLabel: "Organize your first trip",
      ctaHref: "/organizer",
    });
  });
});
