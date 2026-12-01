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
  it("is true once the return date is before today", () => {
    expect(isTripFinished({ departureDate: "2026-10-01", returnDate: "2026-11-30" }, TODAY)).toBe(true);
  });
  it("is false on the return date itself and before it", () => {
    expect(isTripFinished({ departureDate: "2026-10-01", returnDate: TODAY }, TODAY)).toBe(false);
    expect(isTripFinished({ departureDate: "2026-10-01", returnDate: "2026-12-02" }, TODAY)).toBe(false);
  });
  it("treats a null return date as a single-day trip ending on the departure date", () => {
    expect(isTripFinished({ departureDate: "2026-11-30", returnDate: null }, TODAY)).toBe(true);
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

  it("refuses a trip that has not returned yet with 409", () => {
    expect(checkCanRate(ctx({ returnDate: "2026-12-05" }), "joiner-1", TODAY)).toMatchObject({ ok: false, status: 409 });
    expect(checkCanRate(ctx({ returnDate: TODAY }), "joiner-1", TODAY)).toMatchObject({ ok: false, status: 409 });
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
