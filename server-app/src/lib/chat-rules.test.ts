import { describe, expect, it } from "vitest";
import { canPostConversation, canReadConversation, checkCanStartDirect } from "./chat-rules";

// ctx = { kind, organizerId, joinerId (null for a group chat), isMember, tripStatus }
const group = (over: object = {}) => ({ kind: "group" as const, organizerId: "org", joinerId: null, isMember: false, tripStatus: "active" as const, ...over });
const dm = (over: object = {}) => ({ kind: "direct" as const, organizerId: "org", joinerId: "jo", isMember: false, tripStatus: "active" as const, ...over });

describe("canReadConversation", () => {
  it("lets the organizer and a current member read a group chat", () => {
    expect(canReadConversation(group(), "org")).toBe(true);
    expect(canReadConversation(group({ isMember: true }), "m-1")).toBe(true);
  });
  it("denies an ex-member (no longer in trip_members) the group chat", () => {
    expect(canReadConversation(group({ isMember: false }), "ex-member")).toBe(false);
  });
  it("lets only the organizer and the joiner read a DM", () => {
    expect(canReadConversation(dm(), "org")).toBe(true);
    expect(canReadConversation(dm(), "jo")).toBe(true);
  });
  it("denies a third party a DM, even a trip member", () => {
    expect(canReadConversation(dm(), "other")).toBe(false);
    expect(canReadConversation(dm({ isMember: true }), "other")).toBe(false);
  });
  it("keeps a DM open to the joiner after they left the trip", () => {
    expect(canReadConversation(dm({ isMember: false }), "jo")).toBe(true);
  });
  it("still allows reading a cancelled trip's history", () => {
    expect(canReadConversation(group({ tripStatus: "cancelled" }), "org")).toBe(true);
  });
});

describe("canPostConversation", () => {
  it("allows a participant on an active or full trip", () => {
    expect(canPostConversation(group(), "org")).toEqual({ ok: true });
    expect(canPostConversation(group({ isMember: true, tripStatus: "full" }), "m-1")).toEqual({ ok: true });
    expect(canPostConversation(dm(), "jo")).toEqual({ ok: true });
  });
  it("refuses a cancelled trip with 409", () => {
    expect(canPostConversation(group({ tripStatus: "cancelled" }), "org")).toMatchObject({ ok: false, status: 409 });
    expect(canPostConversation(dm({ tripStatus: "cancelled" }), "jo")).toMatchObject({ ok: false, status: 409 });
  });
  it("refuses a non-participant", () => {
    expect(canPostConversation(group(), "ex-member").ok).toBe(false);
    expect(canPostConversation(dm(), "other").ok).toBe(false);
  });
});

describe("checkCanStartDirect", () => {
  const trip = (over: object = {}) => ({ organizerId: "org", status: "active" as const, targetHasLink: false, ...over });

  it("lets a joiner ask the organizer, and the target is the caller", () => {
    expect(checkCanStartDirect(trip(), "jo")).toEqual({ ok: true, joinerId: "jo" });
    expect(checkCanStartDirect(trip({ status: "full" }), "jo", "jo")).toEqual({ ok: true, joinerId: "jo" });
  });
  it("refuses a joiner on a cancelled trip with 409", () => {
    expect(checkCanStartDirect(trip({ status: "cancelled" }), "jo")).toMatchObject({ ok: false, status: 409 });
  });
  it("refuses a joiner who passes a foreign joinerId with 403", () => {
    expect(checkCanStartDirect(trip(), "jo", "someone-else")).toMatchObject({ ok: false, status: 403 });
  });
  it("lets the organizer DM a user with a request or membership", () => {
    expect(checkCanStartDirect(trip({ targetHasLink: true }), "org", "jo")).toEqual({ ok: true, joinerId: "jo" });
  });
  it("refuses the organizer a DM with a user without request or membership, 403", () => {
    expect(checkCanStartDirect(trip({ targetHasLink: false }), "org", "stranger")).toMatchObject({ ok: false, status: 403 });
  });
  it("refuses the organizer DMing themselves", () => {
    expect(checkCanStartDirect(trip({ targetHasLink: true }), "org", "org").ok).toBe(false);
  });
  it("refuses the organizer with no joinerId", () => {
    expect(checkCanStartDirect(trip(), "org").ok).toBe(false);
  });
});
