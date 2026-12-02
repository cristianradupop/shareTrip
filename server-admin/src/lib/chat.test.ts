import { describe, expect, it } from "vitest";
import { formatChatTime, inboxHref, mergeMessages, pollAfter } from "./chat";

// Assumed signatures (server-admin/src/lib/chat.ts, the plan leaves them open):
//   mergeMessages(current, incoming): ChatMessage[]            dedupe by id, sort by (createdAt, id)
//   pollAfter(messages): string | null                          newest createdAt minus 10 s, ISO; null when empty
//   inboxHref(base, { c?, trip?, with? }): string               base = "/joiner/messages" | "/organizer/messages"
const m = (id: string, createdAt: string) => ({ id, conversationId: "c", senderId: "u", senderName: "U", senderImage: null, senderVerified: false, body: id, createdAt });
const ids = (xs: { id: string }[]) => xs.map((x) => x.id);

describe("mergeMessages", () => {
  it("dedupes by id", () => {
    const merged = mergeMessages([m("a", "2026-11-28T10:00:00.000Z")], [m("a", "2026-11-28T10:00:00.000Z"), m("b", "2026-11-28T10:01:00.000Z")]);
    expect(ids(merged)).toEqual(["a", "b"]);
  });
  it("sorts by createdAt, then id", () => {
    const merged = mergeMessages(
      [m("z", "2026-11-28T10:02:00.000Z"), m("b", "2026-11-28T10:01:00.000Z")],
      [m("a", "2026-11-28T10:01:00.000Z"), m("c", "2026-11-28T10:00:00.000Z")],
    );
    expect(ids(merged)).toEqual(["c", "a", "b", "z"]);
  });
  it("returns the current list when there is nothing new, and handles empties", () => {
    expect(ids(mergeMessages([m("a", "2026-11-28T10:00:00.000Z")], []))).toEqual(["a"]);
    expect(mergeMessages([], [])).toEqual([]);
  });
});

describe("pollAfter", () => {
  it("is null when there are no messages", () => {
    expect(pollAfter([])).toBeNull();
  });
  it("is the newest createdAt minus 10 seconds", () => {
    expect(pollAfter([m("a", "2026-11-28T10:00:00.000Z"), m("b", "2026-11-28T10:05:30.000Z")])).toBe("2026-11-28T10:05:20.000Z");
  });
  it("finds the newest even when the list is not sorted", () => {
    expect(pollAfter([m("b", "2026-11-28T10:05:30.000Z"), m("a", "2026-11-28T10:00:00.000Z")])).toBe("2026-11-28T10:05:20.000Z");
  });
});

describe("inboxHref", () => {
  it("opens a conversation with ?c= (a group chat uses the trip id)", () => {
    expect(inboxHref("/joiner/messages", { c: "conv-1" })).toBe("/joiner/messages?c=conv-1");
    expect(inboxHref("/organizer/messages", { c: "trip-1" })).toBe("/organizer/messages?c=trip-1");
  });
  it("builds the joiner DM draft with ?trip=", () => {
    expect(inboxHref("/joiner/messages", { trip: "trip-1" })).toBe("/joiner/messages?trip=trip-1");
  });
  it("builds the organizer DM draft with ?trip=&with=", () => {
    expect(inboxHref("/organizer/messages", { trip: "trip-1", with: "user-2" })).toBe("/organizer/messages?trip=trip-1&with=user-2");
  });
  it("is the bare base with no params", () => {
    expect(inboxHref("/joiner/messages", {})).toBe("/joiner/messages");
  });
});

describe("formatChatTime follows the UI locale", () => {
  // Built from local components so the test does not depend on the machine's time zone.
  const at = (d: number, h: number, m: number) => new Date(2026, 11, d, h, m).toISOString();
  const now = new Date(2026, 11, 2, 18, 0);
  const plain = (s: string) => s.replace(/[  ]/g, " ");

  it("shows the time for today: 12h in English, 24h in Romanian", () => {
    expect(plain(formatChatTime(at(2, 15, 45), now, "en-US"))).toBe("3:45 PM");
    expect(plain(formatChatTime(at(2, 14, 5), now, "ro-RO"))).toBe("14:05");
  });
  it("shows the day and short month for other days in the locale", () => {
    expect(plain(formatChatTime(at(1, 9, 0), now, "ro-RO"))).toBe("1 dec.");
    expect(plain(formatChatTime(at(1, 9, 0), now, "de-DE"))).toMatch(/Dez/);
  });
  it("defaults to en-US and returns an empty string for an invalid date", () => {
    expect(plain(formatChatTime(at(2, 15, 45), now))).toBe("3:45 PM");
    expect(formatChatTime("not a date", now, "ro-RO")).toBe("");
  });
});
