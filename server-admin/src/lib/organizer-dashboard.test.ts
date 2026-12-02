import { describe, expect, it } from "vitest";
import { countdown, daysUntil, nextDeparture, seatPercent, seatsTaken, todayUtc, tripCardStatus } from "./organizer-dashboard";

describe("daysUntil", () => {
  it("counts calendar days in UTC", () => {
    expect(daysUntil("2027-03-05", "2027-03-05")).toBe(0);
    expect(daysUntil("2027-03-06", "2027-03-05")).toBe(1);
    expect(daysUntil("2027-03-01", "2027-02-27")).toBe(2);
    expect(daysUntil("2027-03-01", "2027-03-02")).toBe(-1);
  });

  it("crosses a daylight-saving change without drifting", () => {
    expect(daysUntil("2027-03-29", "2027-03-27")).toBe(2);
    expect(daysUntil("2027-11-02", "2027-10-30")).toBe(3);
  });
});

describe("countdown", () => {
  it("names today and tomorrow, counts the rest, hides the past", () => {
    expect(countdown("2027-03-05", "2027-03-05")).toEqual({ kind: "today" });
    expect(countdown("2027-03-06", "2027-03-05")).toEqual({ kind: "tomorrow" });
    expect(countdown("2027-03-15", "2027-03-05")).toEqual({ kind: "days", days: 10 });
    expect(countdown("2027-03-04", "2027-03-05")).toBeNull();
  });
});

describe("tripCardStatus", () => {
  it("lets cancelled win, then completed, then full", () => {
    expect(tripCardStatus({ status: "cancelled", departureDate: "2020-01-01", joined: 0, maxTravelers: 4 }, "2027-01-01")).toBe("cancelled");
    expect(tripCardStatus({ status: "full", departureDate: "2020-01-01", joined: 0, maxTravelers: 4 }, "2027-01-01")).toBe("completed");
    expect(tripCardStatus({ status: "full", departureDate: "2027-01-01", joined: 0, maxTravelers: 4 }, "2027-01-01")).toBe("full");
    expect(tripCardStatus({ status: "active", departureDate: "2027-01-02", joined: 0, maxTravelers: 4 }, "2027-01-01")).toBe("active");
  });
});

describe("nextDeparture", () => {
  const t = (id: string, departureDate: string, status = "active") => ({ id, departureDate, status });
  it("picks the nearest upcoming non-cancelled trip", () => {
    const trips = [t("a", "2027-05-01"), t("b", "2027-02-01"), t("c", "2027-01-10", "cancelled"), t("d", "2026-12-01")];
    expect(nextDeparture(trips, "2027-01-01")?.id).toBe("b");
  });
  it("is null when nothing is upcoming", () => {
    expect(nextDeparture([t("d", "2026-12-01")], "2027-01-01")).toBeNull();
    expect(nextDeparture([], "2027-01-01")).toBeNull();
  });
});

describe("seatPercent", () => {
  it("clamps and survives zero seats", () => {
    expect(seatPercent(1, 4)).toBe(25);
    expect(seatPercent(9, 4)).toBe(100);
    expect(seatPercent(1, 0)).toBe(0);
  });
});

describe("todayUtc", () => {
  it("is the UTC date", () => {
    expect(todayUtc(new Date("2027-03-05T23:30:00Z"))).toBe("2027-03-05");
  });
});

describe("seats count the organizer (as the feed)", () => {
  it("an active trip with no seat left shows as full", () => {
    expect(seatsTaken(3)).toBe(4);
    expect(tripCardStatus({ status: "active", departureDate: "2027-01-02", joined: 3, maxTravelers: 4 }, "2027-01-01")).toBe("full");
    expect(tripCardStatus({ status: "active", departureDate: "2027-01-02", joined: 2, maxTravelers: 4 }, "2027-01-01")).toBe("active");
  });
});
