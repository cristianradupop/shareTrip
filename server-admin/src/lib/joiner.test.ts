import { describe, expect, it } from "vitest";
import type { JoinerRequest, JoinerTrip } from "server-app/shared";
import {
  PROFILE_FIELDS_TOTAL,
  QUICK_GUIDE_STORAGE_KEY,
  badgeLabel,
  canCancelRequest,
  findJoinerTrip,
  profileStrength,
  quickGuideState,
} from "./joiner";

const full = {
  firstName: "Ana",
  lastName: "Pop",
  image: "https://x/y.jpg",
  phone: "0700",
  address: "Str 1",
  gender: "female" as const,
};
const empty = { firstName: "", lastName: "", image: null, phone: "", address: "", gender: null };

describe("profileStrength", () => {
  it("has 6 fields", () => expect(PROFILE_FIELDS_TOTAL).toBe(6));
  it("0/6 is 0", () => {
    expect(profileStrength(empty)).toEqual({ percent: 0, filled: 0, total: 6, complete: false });
  });
  it("1/6 rounds to 17", () => {
    const r = profileStrength({ ...empty, firstName: "Ana" });
    expect(r.percent).toBe(17);
    expect(r.filled).toBe(1);
  });
  it("3/6 is 50", () => {
    expect(profileStrength({ ...empty, firstName: "A", lastName: "B", phone: "1" }).percent).toBe(50);
  });
  it("6/6 is 100 and complete", () => {
    expect(profileStrength(full)).toEqual({ percent: 100, filled: 6, total: 6, complete: true });
  });
  it("whitespace-only is empty", () => {
    expect(profileStrength({ ...full, firstName: "   ", address: " \t" }).filled).toBe(4);
  });
  it("null gender or image is empty", () => {
    expect(profileStrength({ ...full, gender: null, image: null }).filled).toBe(4);
  });
});

describe("quickGuideState", () => {
  const base = { profileComplete: false, hasRequested: false, hasApprovedTrip: false, dismissed: false };
  it("uses the storage key", () => expect(QUICK_GUIDE_STORAGE_KEY).toBe("tt_joiner_guide_dismissed"));
  it("visible by default with done flags false", () => {
    const s = quickGuideState(base);
    expect(s.visible).toBe(true);
    expect(s.steps).toEqual([
      { id: "profile", done: false },
      { id: "request", done: false },
      { id: "chat", done: false },
    ]);
  });
  it("dismissed hides it", () => {
    expect(quickGuideState({ ...base, dismissed: true }).visible).toBe(false);
  });
  it("hides when profile, request and chat are all done", () => {
    expect(
      quickGuideState({ ...base, profileComplete: true, hasRequested: true, hasChatted: true }).visible,
    ).toBe(false);
  });
  it("stays visible when the chat step is missing", () => {
    expect(
      quickGuideState({ ...base, profileComplete: true, hasRequested: true, hasChatted: false }).visible,
    ).toBe(true);
  });
  it("stays visible when the request or profile step is missing", () => {
    expect(quickGuideState({ ...base, profileComplete: true, hasRequested: false, hasChatted: true }).visible).toBe(true);
    expect(quickGuideState({ ...base, profileComplete: false, hasRequested: true, hasChatted: true }).visible).toBe(true);
  });
  it("step flags follow the inputs, and chat follows hasChatted", () => {
    const s = quickGuideState({ ...base, profileComplete: true, hasRequested: true, hasChatted: true });
    expect(s.steps.map((x) => x.done)).toEqual([true, true, true]);
    const t = quickGuideState({ ...base, profileComplete: true, hasRequested: true, hasChatted: false });
    expect(t.steps.map((x) => x.done)).toEqual([true, true, false]);
  });
});

describe("badgeLabel", () => {
  it("null for 0, negative, NaN", () => {
    expect(badgeLabel(0)).toBeNull();
    expect(badgeLabel(-1)).toBeNull();
    expect(badgeLabel(NaN)).toBeNull();
  });
  it("shows the count", () => expect(badgeLabel(3)).toBe("3"));
  it("9 stays, above 9 is 9+", () => {
    expect(badgeLabel(9)).toBe("9");
    expect(badgeLabel(12)).toBe("9+");
  });
});

describe("canCancelRequest", () => {
  it("true only for pending", () => {
    expect(canCancelRequest("pending")).toBe(true);
    expect(canCancelRequest("approved")).toBe(false);
    expect(canCancelRequest("declined")).toBe(false);
  });
});

describe("findJoinerTrip", () => {
  const req = (o: Partial<JoinerRequest> = {}): JoinerRequest => ({
    tripId: "r1",
    status: "pending",
    destinationCity: "Lisbon",
    destinationCountry: "Portugal",
    departureDate: "2026-12-01",
    returnDate: "2026-12-05",
    photoUrl: "https://x/p.jpg",
    organizerImage: "https://x/o.jpg",
    organizerName: "Bob",
    ...o,
  });
  const trip = (o: Partial<JoinerTrip> = {}): JoinerTrip => ({
    id: "m1",
    destinationCity: "Rome",
    destinationCountry: "Italy",
    departureDate: "2027-01-01",
    returnDate: null,
    organizerName: "Cleo",
    status: "active",
    ...o,
  });

  it("found via a request with its status", () => {
    const d = findJoinerTrip({ trips: [], requests: [req({ status: "declined" })] }, "r1");
    expect(d).toMatchObject({
      id: "r1",
      destinationCity: "Lisbon",
      organizerName: "Bob",
      organizerImage: "https://x/o.jpg",
      photoUrl: "https://x/p.jpg",
      myStatus: "declined",
      tripStatus: null,
    });
  });
  it("found via membership only is approved, with tripStatus", () => {
    const d = findJoinerTrip({ trips: [trip({ status: "full" })], requests: [] }, "m1");
    expect(d).toMatchObject({
      id: "m1",
      destinationCity: "Rome",
      myStatus: "approved",
      tripStatus: "full",
      photoUrl: null,
      organizerImage: null,
    });
  });
  it("request and membership together: tripStatus from membership", () => {
    const d = findJoinerTrip(
      { trips: [trip({ id: "r1", status: "cancelled" })], requests: [req({ status: "approved" })] },
      "r1",
    );
    expect(d?.myStatus).toBe("approved");
    expect(d?.tripStatus).toBe("cancelled");
  });
  it("unknown id gives null", () => {
    expect(findJoinerTrip({ trips: [trip()], requests: [req()] }, "nope")).toBeNull();
  });
});
