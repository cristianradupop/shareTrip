import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/db/client", async () => (await import("../test/helpers")).dbModule());

import { toJoinerTripDetail } from "./trips";

const base = {
  id: "trip-1",
  destinationCity: "Lisbon",
  destinationCountry: "Portugal",
  departureDate: "2027-03-05",
  returnDate: null,
  organizerName: "Ana P.",
  organizerId: "user-1",
  organizerImage: "https://img.example/ana.jpg",
  photoUrl: "https://img.example/cover.jpg",
  status: "active" as const,
  isMember: false,
  requestStatus: null,
};

describe("toJoinerTripDetail", () => {
  it.each(["pending", "approved", "declined"] as const)("request only (%s): myStatus is the request status, tripStatus null", (s) => {
    const d = toJoinerTripDetail({ ...base, requestStatus: s });
    expect(d).toMatchObject({ id: "trip-1", myStatus: s, tripStatus: null, organizerName: "Ana P." });
  });

  it("member only: approved, trip status shown, real cover and avatar", () => {
    const d = toJoinerTripDetail({ ...base, isMember: true, status: "full" });
    expect(d).toMatchObject({
      myStatus: "approved",
      tripStatus: "full",
      photoUrl: "https://img.example/cover.jpg",
      organizerImage: "https://img.example/ana.jpg",
    });
  });

  it("member plus request: request status wins, trip status shown", () => {
    const d = toJoinerTripDetail({ ...base, isMember: true, requestStatus: "declined", status: "cancelled" });
    expect(d).toMatchObject({ myStatus: "declined", tripStatus: "cancelled" });
  });

  it("neither request nor membership gives null", () => {
    expect(toJoinerTripDetail(base)).toBeNull();
  });

  it("returns only the detail fields, not the raw trip status or flags", () => {
    const d = toJoinerTripDetail({ ...base, isMember: true });
    expect(d).not.toHaveProperty("status");
    expect(d).not.toHaveProperty("isMember");
    expect(d).not.toHaveProperty("requestStatus");
  });
});
