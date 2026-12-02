import { describe, expect, it } from "vitest";
import { JOIN_TRIP_LOGIN_HREF, NEW_TRIP_LOGIN_HREF, homeNewTripUrl, isNewTripOpen } from "./new-trip-url";
import { safeNext } from "./safe-next";

describe("homeNewTripUrl", () => {
  it("opens with no other params", () => {
    expect(homeNewTripUrl("", true)).toBe("/?new=1");
  });

  it("keeps other params when opening", () => {
    expect(homeNewTripUrl("?city=Paris", true)).toBe("/?city=Paris&new=1");
  });

  it("closes to / when nothing is left", () => {
    expect(homeNewTripUrl("?new=1", false)).toBe("/");
  });

  it("keeps other params when closing", () => {
    expect(homeNewTripUrl("?city=Paris&new=1", false)).toBe("/?city=Paris");
  });

  it("opening twice leaves one new=1", () => {
    expect(homeNewTripUrl("?new=1", true)).toBe("/?new=1");
  });
});

describe("NEW_TRIP_LOGIN_HREF", () => {
  it("carries next=/?new=1 and safeNext accepts it", () => {
    const next = new URL(NEW_TRIP_LOGIN_HREF, "http://x").searchParams.get("next");
    expect(next).toBe("/?new=1");
    expect(safeNext(next)).toBe("/?new=1");
  });
});

describe("JOIN_TRIP_LOGIN_HREF", () => {
  it("carries next=/#trips and safeNext accepts it", () => {
    const next = new URL(JOIN_TRIP_LOGIN_HREF, "http://x").searchParams.get("next");
    expect(next).toBe("/#trips");
    expect(safeNext(next)).toBe("/#trips");
  });
});

describe("isNewTripOpen", () => {
  const params = (v: string | null) => ({ get: (name: string) => (name === "new" ? v : null) });
  it("is true only for 1", () => {
    expect(isNewTripOpen(params("1"))).toBe(true);
    expect(isNewTripOpen(params("0"))).toBe(false);
    expect(isNewTripOpen(params("true"))).toBe(false);
    expect(isNewTripOpen(params(""))).toBe(false);
    expect(isNewTripOpen(params(null))).toBe(false);
  });
});
