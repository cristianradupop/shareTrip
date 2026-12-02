import { describe, expect, it } from "vitest";
import { formatAverage, newOrganizerCopy } from "./rating";

describe("formatAverage", () => {
  it("formats with one decimal in en-US by default", () => {
    expect(formatAverage(4.8)).toBe("4.8");
    expect(formatAverage(5)).toBe("5.0");
  });
  it("rounds to one decimal", () => {
    expect(formatAverage(4.26)).toBe("4.3");
  });
  it("uses the locale's decimal separator", () => {
    expect(formatAverage(4.8, "de-DE")).toBe("4,8");
    expect(formatAverage(5, "ro-RO")).toBe("5,0");
    expect(formatAverage(4.8, "en-US")).toBe("4.8");
  });
});

// The visible texts moved to messages (rating.*); the helper only picks the voice and the link.
describe("newOrganizerCopy", () => {
  it("speaks to a visitor and links to the feed", () => {
    expect(newOrganizerCopy("Ana", false)).toEqual({ variant: "visitor", ctaHref: "/" });
  });
  it("speaks to the organizer themself and links to /organizer", () => {
    expect(newOrganizerCopy("Ana", true)).toEqual({ variant: "self", ctaHref: "/organizer" });
  });
});
