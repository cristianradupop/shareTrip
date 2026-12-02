import { describe, expect, it } from "vitest";
import { checkCanRate, isTripFinished } from "./rating-rules";

// Assumed context (from loadRatingContext): { organizerId, status, departureDate, returnDate (null = single day),
// isMember, alreadyRated }. `today` is passed in as YYYY-MM-DD, never read from the clock.
const TODAY = "2026-12-01";
const ctx = (over: object = {}) => ({
  organizerId: "org-1",
  status: "active" as const,
  departureDate: "2026-10-01",
  returnDate: "2026-10-10" as string | null,
  isMember: true,
  alreadyRated: false,
  ...over,
});

describe("isTripFinished", () => {
  // Rule changed by the human on 2026-12-02: a trip can be rated once it has started ("Completed" badge,
  // departure before today), no longer only after the return date.
  it("is true once the departure date is before today, even if the return date is still ahead", () => {
    expect(isTripFinished({ departureDate: "2026-10-01", returnDate: "2026-11-30" }, TODAY)).toBe(true);
    expect(isTripFinished({ departureDate: "2026-10-01", returnDate: TODAY }, TODAY)).toBe(true);
    expect(isTripFinished({ departureDate: "2026-10-01", returnDate: "2027-12-02" }, TODAY)).toBe(true);
  });
  it("is false on the departure day itself and before it", () => {
    expect(isTripFinished({ departureDate: TODAY, returnDate: "2027-01-05" }, TODAY)).toBe(false);
    expect(isTripFinished({ departureDate: TODAY, returnDate: null }, TODAY)).toBe(false);
    expect(isTripFinished({ departureDate: "2027-01-01", returnDate: null }, TODAY)).toBe(false);
  });
});

describe("checkCanRate", () => {
  it("allows an approved member of a finished, active trip", () => {
    expect(checkCanRate(ctx(), "joiner-1", TODAY)).toEqual({ ok: true });
  });

  it("allows a member of a finished full trip", () => {
    expect(checkCanRate(ctx({ status: "full" }), "joiner-1", TODAY)).toEqual({ ok: true });
  });

  it("allows a trip with no return date whose departure is in the past", () => {
    expect(checkCanRate(ctx({ returnDate: null, departureDate: "2026-11-01" }), "joiner-1", TODAY)).toEqual({ ok: true });
  });

  it("refuses the organizer with 403, even if they appear as a member", () => {
    expect(checkCanRate(ctx({ isMember: true }), "org-1", TODAY)).toMatchObject({ ok: false, status: 403 });
    expect(checkCanRate(ctx({ isMember: false }), "org-1", TODAY)).toMatchObject({ ok: false, status: 403 });
  });

  it("refuses a non-member with 403", () => {
    expect(checkCanRate(ctx({ isMember: false }), "stranger", TODAY)).toMatchObject({ ok: false, status: 403 });
  });

  it("refuses a cancelled trip with 409", () => {
    expect(checkCanRate(ctx({ status: "cancelled" }), "joiner-1", TODAY)).toMatchObject({ ok: false, status: 409 });
  });

  it("allows a trip that has started but not returned yet (rule since 2026-12-02)", () => {
    expect(checkCanRate(ctx({ returnDate: "2026-12-05" }), "joiner-1", TODAY)).toEqual({ ok: true });
    expect(checkCanRate(ctx({ returnDate: TODAY }), "joiner-1", TODAY)).toEqual({ ok: true });
  });
  it("refuses a trip that has not started yet with 409", () => {
    expect(checkCanRate(ctx({ departureDate: TODAY, returnDate: "2026-12-05" }), "joiner-1", TODAY)).toMatchObject({ ok: false, status: 409 });
    expect(checkCanRate(ctx({ departureDate: "2027-01-01", returnDate: null }), "joiner-1", TODAY)).toMatchObject({ ok: false, status: 409 });
  });

  it("refuses a no-return-date trip departing today or later with 409", () => {
    expect(checkCanRate(ctx({ returnDate: null, departureDate: TODAY }), "joiner-1", TODAY)).toMatchObject({ ok: false, status: 409 });
  });

  it("refuses a second rating with 409", () => {
    expect(checkCanRate(ctx({ alreadyRated: true }), "joiner-1", TODAY)).toMatchObject({ ok: false, status: 409 });
  });

  it("returns an error message with every refusal", () => {
    const r = checkCanRate(ctx({ alreadyRated: true }), "joiner-1", TODAY);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error).toEqual(expect.any(String));
  });
});
