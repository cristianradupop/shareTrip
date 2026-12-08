import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/db/client", async () => (await import("../test/helpers")).dbModule());

import { toJoinerTrip } from "./trips";

const row = {
  id: "trip-1",
  destinationCity: "Hurghada",
  destinationCountry: "Egypt",
  departureDate: "2026-11-01",
  returnDate: "2026-11-08",
  organizerName: "Cristian Radu P.",
  status: "active" as const,
  organizerId: "org-1",
  organizerRatingAvg: null,
  organizerRatingCount: 0,
  myRatingStars: null,
};
const TODAY = "2026-12-02";

describe("toJoinerTrip review entry", () => {
  it("can rate a finished, not cancelled trip the joiner has not rated", () => {
    expect(toJoinerTrip(row, TODAY)).toMatchObject({ canRate: true, myRatingStars: null });
  });
  it("can rate once the trip has departed, before the return date", () => {
    expect(toJoinerTrip({ ...row, returnDate: "2026-12-10" }, TODAY).canRate).toBe(true);
  });
  it("cannot rate before departure", () => {
    expect(toJoinerTrip({ ...row, departureDate: TODAY, returnDate: "2026-12-10" }, TODAY).canRate).toBe(false);
  });
  it("single-day trip (no return date) can be rated after the departure day", () => {
    expect(toJoinerTrip({ ...row, returnDate: null }, TODAY).canRate).toBe(true);
  });
  it("cannot rate a cancelled trip", () => {
    expect(toJoinerTrip({ ...row, status: "cancelled" }, TODAY).canRate).toBe(false);
  });
  it("already rated: no button, the stars are passed through", () => {
    expect(toJoinerTrip({ ...row, myRatingStars: 4 }, TODAY)).toMatchObject({ canRate: false, myRatingStars: 4 });
  });
  it("keeps the organizer rating summary", () => {
    expect(toJoinerTrip({ ...row, organizerRatingAvg: "4.75", organizerRatingCount: 4 }, TODAY).organizerRating).toEqual({ averageRating: 4.8, count: 4 });
  });
});

describe("toJoinerTrip for a trip the user organizes", () => {
  it("never offers a review of your own trip, even when finished", () => {
    expect(toJoinerTrip({ ...row, role: "organizer" }, TODAY)).toMatchObject({ role: "organizer", canRate: false });
  });
  it("keeps the review entry for a trip the user joined", () => {
    expect(toJoinerTrip({ ...row, role: "member" }, TODAY)).toMatchObject({ role: "member", canRate: true });
  });
});
