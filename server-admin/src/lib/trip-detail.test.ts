import { describe, expect, it } from "vitest";
import { metaDescription, tripLengthDays, tripPageTitle } from "./trip-detail";

describe("tripLengthDays", () => {
  it("counts a same-day trip as 1", () => {
    expect(tripLengthDays("2027-03-10", "2027-03-10")).toBe(1);
  });
  it("counts both ends: 10th to 12th is 3", () => {
    expect(tripLengthDays("2027-03-10", "2027-03-12")).toBe(3);
  });
  it("works across a month boundary", () => {
    expect(tripLengthDays("2027-01-30", "2027-02-02")).toBe(4);
  });
  it("is null without a return date", () => {
    expect(tripLengthDays("2027-03-10", null)).toBeNull();
  });
});

describe("metaDescription", () => {
  it("returns short text unchanged", () => {
    expect(metaDescription("A short plan")).toBe("A short plan");
  });
  it("collapses whitespace and line breaks", () => {
    expect(metaDescription("a  b\n\nc\td")).toBe("a b c d");
  });
  it("cuts long text to at most 160 chars ending with an ellipsis", () => {
    const out = metaDescription("word ".repeat(100));
    expect(out.length).toBeLessThanOrEqual(160);
    expect(out.endsWith("…")).toBe(true);
  });
  it("honours a custom max", () => {
    const out = metaDescription("abcdefghijklmnop", 10);
    expect(out.length).toBeLessThanOrEqual(10);
    expect(out.endsWith("…")).toBe(true);
  });
});

describe("tripPageTitle", () => {
  it("is 'City, Country · TripTogether'", () => {
    expect(tripPageTitle("Lisbon", "Portugal")).toBe("Lisbon, Portugal · TripTogether");
  });
});
