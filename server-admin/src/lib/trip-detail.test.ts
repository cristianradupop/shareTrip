import { describe, expect, it } from "vitest";
import type { TripAccommodation } from "server-app/shared";
import { accommodationView, metaDescription, tripLengthDays } from "./trip-detail";

const EMPTY: TripAccommodation = { type: null, stars: null, roomType: null, facilities: [], location: null, link: null };

describe("accommodationView", () => {
  it("is null for undefined and for an all-empty accommodation", () => {
    expect(accommodationView(undefined)).toBeNull();
    expect(accommodationView(EMPTY)).toBeNull();
  });

  it("is { own: true } for type own", () => {
    const v = accommodationView({ ...EMPTY, type: "own" });
    expect(v).toMatchObject({ own: true });
    expect(v).not.toHaveProperty("linkHost");
  });

  it("is { own: true } for type own even if stale fields remain", () => {
    const v = accommodationView({ ...EMPTY, type: "own", stars: 3, facilities: ["wifi"], link: "https://example.com" });
    expect(v).toMatchObject({ own: true });
    expect(v).not.toHaveProperty("linkHost");
  });

  it("gives the fields and the link hostname for a full accommodation", () => {
    const v = accommodationView({
      type: "hotel",
      stars: 4,
      roomType: "double",
      facilities: ["wifi", "pool"],
      location: "Rua Augusta 1",
      link: "https://www.example.com/hotel?x=1",
    });
    expect(v).toMatchObject({
      type: "hotel",
      stars: 4,
      roomType: "double",
      facilities: ["wifi", "pool"],
      location: "Rua Augusta 1",
      link: "https://www.example.com/hotel?x=1",
      linkHost: "www.example.com",
    });
    expect(v).not.toMatchObject({ own: true });
  });

  it("shows a section with only some fields set", () => {
    const v = accommodationView({ ...EMPTY, facilities: ["parking"] });
    expect(v).toMatchObject({ facilities: ["parking"] });
    expect(v).not.toHaveProperty("linkHost");
  });

  it.each(["javascript:alert(1)", "data:text/html,x", "ftp://x", "example.com"])("gives no linkHost for the non-http link %j", (link) => {
    const v = accommodationView({ ...EMPTY, type: "hotel", link });
    expect(v).not.toBeNull();
    expect(v).not.toHaveProperty("linkHost");
  });
});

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
