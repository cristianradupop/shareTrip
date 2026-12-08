import { describe, expect, it } from "vitest";
import {
  JOINER_TRIP_STATUSES,
  PROFILE_FIELDS_TOTAL,
  QUICK_GUIDE_STORAGE_KEY,
  REQUEST_STATUSES,
  badgeLabel,
  canCancelRequest,
  joinerCardView,
  joinerTripStatus,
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

describe("status constants", () => {
  it("REQUEST_STATUSES", () => expect([...REQUEST_STATUSES]).toEqual(["pending", "approved", "declined"]));
  it("JOINER_TRIP_STATUSES", () => {
    expect([...JOINER_TRIP_STATUSES]).toEqual(["upcoming", "full", "completed", "cancelled"]);
  });
});

describe("joinerTripStatus", () => {
  const today = "2026-12-02";
  it("cancelled beats departed", () => {
    expect(joinerTripStatus({ status: "cancelled", departureDate: "2026-01-01" }, today)).toBe("cancelled");
  });
  it("cancelled in the future is cancelled", () => {
    expect(joinerTripStatus({ status: "cancelled", departureDate: "2027-01-01" }, today)).toBe("cancelled");
  });
  it("departed is completed, even when full", () => {
    expect(joinerTripStatus({ status: "full", departureDate: "2026-12-01" }, today)).toBe("completed");
    expect(joinerTripStatus({ status: "active", departureDate: "2026-12-01" }, today)).toBe("completed");
  });
  it("a trip leaving today has not departed yet", () => {
    expect(joinerTripStatus({ status: "active", departureDate: today }, today)).toBe("upcoming");
  });
  it("full when not departed", () => {
    expect(joinerTripStatus({ status: "full", departureDate: "2027-01-01" }, today)).toBe("full");
  });
  it("upcoming otherwise", () => {
    expect(joinerTripStatus({ status: "active", departureDate: "2027-01-01" }, today)).toBe("upcoming");
  });
});

describe("canCancelRequest", () => {
  it("true only for pending", () => {
    expect(canCancelRequest("pending")).toBe(true);
    expect(canCancelRequest("approved")).toBe(false);
    expect(canCancelRequest("declined")).toBe(false);
  });
});

describe("joinerCardView", () => {
  const base = {
    id: "t1",
    destinationCity: "Rome",
    destinationCountry: "Italy",
    departureDate: "2026-11-01",
    returnDate: "2026-11-05",
    organizerName: "Ana P.",
    status: "active" as const,
    organizerId: "org-1",
  };
  const TODAY = "2026-12-08";

  it("a joined, finished trip shows the View link and no organizer label", () => {
    expect(joinerCardView({ ...base, role: "member" }, TODAY)).toEqual({ organizedByMe: false, showView: true, showEdit: false });
  });
  it("a trip I organize gets the organizer label and no View link (the joiner detail page has no data for it)", () => {
    expect(joinerCardView({ ...base, role: "organizer" }, TODAY)).toEqual({ organizedByMe: true, showView: false, showEdit: false });
  });
  it("an upcoming trip shows no View link", () => {
    expect(joinerCardView({ ...base, departureDate: "2027-01-10", returnDate: "2027-01-12", role: "member" }, TODAY).showView).toBe(false);
  });
  it("a row without a role (older API) counts as joined", () => {
    expect(joinerCardView(base, TODAY)).toEqual({ organizedByMe: false, showView: true, showEdit: false });
  });
  it("an upcoming trip I organize shows Edit", () => {
    expect(joinerCardView({ ...base, departureDate: "2027-03-15", returnDate: "2027-03-25", role: "organizer" }, TODAY).showEdit).toBe(true);
  });
  it("a trip I organize that departs today can still be edited", () => {
    expect(joinerCardView({ ...base, departureDate: TODAY, returnDate: "2026-12-10", role: "organizer" }, TODAY).showEdit).toBe(true);
  });
  it("a cancelled trip I organize shows no Edit", () => {
    expect(joinerCardView({ ...base, departureDate: "2027-03-15", status: "cancelled", role: "organizer" }, TODAY).showEdit).toBe(false);
  });
  it("an upcoming trip I joined shows no Edit", () => {
    expect(joinerCardView({ ...base, departureDate: "2027-03-15", role: "member" }, TODAY).showEdit).toBe(false);
  });
});
