import { describe, expect, it } from "vitest";
import type { FeedState } from "./feed-state";
import { FEED_RESTORE_KEY, FEED_RESTORE_TTL_MS, isPlainClick, parseSnapshot, snapshotOf } from "./feed-restore";

const NOW = 1_800_000_000_000;
const good = { city: "Rome", size: 20, pageCursor: "c2", prevCursors: [null, "c1"], since: "2026-11-19T09:00:00.000Z", savedAt: NOW - 1000 };
const raw = (o: Record<string, unknown> = {}) => JSON.stringify({ ...good, ...o });

describe("constants", () => {
  it("uses the documented key and a 30 minute TTL", () => {
    expect(FEED_RESTORE_KEY).toBe("tt_feed_return");
    expect(FEED_RESTORE_TTL_MS).toBe(1_800_000);
  });
});

describe("snapshotOf", () => {
  it("keeps only the restorable fields plus savedAt", () => {
    const state = { trips: [], nextCursor: "c3", gen: 4, error: false, ...good } as unknown as FeedState;
    expect(snapshotOf(state, NOW)).toEqual({ ...good, savedAt: NOW });
  });
});

describe("parseSnapshot", () => {
  it("round-trips a valid snapshot", () => {
    expect(parseSnapshot(raw(), NOW)).toEqual(good);
  });
  it("accepts a missing city and null cursors", () => {
    const r = parseSnapshot(raw({ city: undefined, pageCursor: null, prevCursors: [] }), NOW);
    expect(r).not.toBeNull();
    expect(r?.pageCursor).toBeNull();
  });
  it("null for null input", () => {
    expect(parseSnapshot(null, NOW)).toBeNull();
  });
  it("null for bad JSON", () => {
    expect(parseSnapshot("{nope", NOW)).toBeNull();
  });
  it("null for a size outside PAGE_SIZES", () => {
    expect(parseSnapshot(raw({ size: 7 }), NOW)).toBeNull();
  });
  it("null for non-string cursors", () => {
    expect(parseSnapshot(raw({ pageCursor: 5 }), NOW)).toBeNull();
    expect(parseSnapshot(raw({ prevCursors: [null, 3] }), NOW)).toBeNull();
    expect(parseSnapshot(raw({ prevCursors: "c1" }), NOW)).toBeNull();
  });
  it("null once older than the TTL, still valid just inside it", () => {
    expect(parseSnapshot(raw({ savedAt: NOW - FEED_RESTORE_TTL_MS - 1 }), NOW)).toBeNull();
    expect(parseSnapshot(raw({ savedAt: NOW - FEED_RESTORE_TTL_MS + 1 }), NOW)).not.toBeNull();
  });
});

describe("isPlainClick", () => {
  const ev = (o: Record<string, unknown> = {}) => ({
    button: 0,
    metaKey: false,
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    defaultPrevented: false,
    ...o,
  });
  it("true for a plain left click", () => {
    expect(isPlainClick(ev())).toBe(true);
  });
  it.each(["metaKey", "ctrlKey", "shiftKey", "altKey"])("false with %s", (k) => {
    expect(isPlainClick(ev({ [k]: true }))).toBe(false);
  });
  it("false for a non-left button", () => {
    expect(isPlainClick(ev({ button: 1 }))).toBe(false);
  });
  it("false when default was prevented", () => {
    expect(isPlainClick(ev({ defaultPrevented: true }))).toBe(false);
  });
});

describe("snapshot filters", () => {
  it("round-trips country, month and total", () => {
    const filtered = { ...good, country: "Italy", month: "2027-03", total: 5 };
    expect(parseSnapshot(JSON.stringify(filtered), NOW)).toEqual(filtered);
    const state = { trips: [], nextCursor: null, gen: 1, error: false, ...filtered } as unknown as FeedState;
    expect(snapshotOf(state, NOW)).toMatchObject({ country: "Italy", month: "2027-03", total: 5 });
  });

  it("rejects non-string country or month and a bad total", () => {
    expect(parseSnapshot(raw({ country: 3 }), NOW)).toBeNull();
    expect(parseSnapshot(raw({ month: ["2027-03"] }), NOW)).toBeNull();
    expect(parseSnapshot(raw({ total: "5" }), NOW)).toBeNull();
    expect(parseSnapshot(raw({ total: -1 }), NOW)).toBeNull();
  });
});
