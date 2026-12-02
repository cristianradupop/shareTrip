import { describe, expect, it } from "vitest";
import type { FeedTrip } from "server-app/shared";
import { feedQuery, feedReducer, mergeTrips, type FeedState } from "./feed-state";

const t = (id: string): FeedTrip =>
  ({
    id,
    city: "Lisbon",
    country: "Portugal",
    departureDate: "2027-03-05",
    returnDate: null,
    budget: "500",
    currency: "EUR",
    transport: "plane",
    gender: "mixed",
    theme: "x",
    maxTravelers: 4,
    createdAt: "2026-11-19T10:00:00.000Z",
    joined: 0,
    organizerName: "Ana P.",
    organizerImage: null,
    organizerVerified: false,
    organizerId: "user-1",
    organizerRating: { averageRating: null, count: 0 },
    photoUrl: null,
    status: "active",
  }) satisfies FeedTrip;
const ids = (xs: FeedTrip[]) => xs.map((x) => x.id);

describe("feedQuery", () => {
  const parse = (q: string) => new URLSearchParams(q.replace(/^\?/, ""));

  it("is empty with no params", () => {
    expect(parse(feedQuery({})).toString()).toBe("");
  });

  it("includes only the given params", () => {
    const p = parse(feedQuery({ city: "Rome", cursor: "c1" }));
    expect(p.get("city")).toBe("Rome");
    expect(p.get("cursor")).toBe("c1");
    expect(p.has("since")).toBe(false);
  });

  it("skips empty and undefined values", () => {
    const p = parse(feedQuery({ city: "", cursor: undefined, since: "2026-01-01T00:00:00.000Z" }));
    expect(p.has("city")).toBe(false);
    expect(p.has("cursor")).toBe(false);
    expect(p.get("since")).toBe("2026-01-01T00:00:00.000Z");
  });

  it("encodes special characters so they round-trip", () => {
    expect(parse(feedQuery({ city: "São Paulo & Co" })).get("city")).toBe("São Paulo & Co");
  });

  it("sends size as a string param", () => {
    expect(parse(feedQuery({ size: 20 })).get("size")).toBe("20");
  });
});

describe("mergeTrips", () => {
  it("appends new trips after the existing ones", () => {
    expect(ids(mergeTrips([t("a"), t("b")], [t("c"), t("d")], "append"))).toEqual(["a", "b", "c", "d"]);
  });

  it("prepends new trips before the existing ones", () => {
    expect(ids(mergeTrips([t("a"), t("b")], [t("c"), t("d")], "prepend"))).toEqual(["c", "d", "a", "b"]);
  });

  it("drops incoming trips whose id already exists, keeping the existing one", () => {
    expect(ids(mergeTrips([t("a"), t("b")], [t("b"), t("c")], "append"))).toEqual(["a", "b", "c"]);
    expect(ids(mergeTrips([t("a"), t("b")], [t("b"), t("c")], "prepend"))).toEqual(["c", "a", "b"]);
  });

  it("does not mutate its inputs", () => {
    const existing = [t("a")];
    mergeTrips(existing, [t("b")], "append");
    expect(ids(existing)).toEqual(["a"]);
  });
});

// Contract assumed (plan T6): FeedState = { trips, pageCursor, prevCursors, nextCursor, size, gen, city, since, error }.
// pageCursor is the cursor that loaded the shown page (null = page 1); prevCursors holds the start cursor of every
// earlier page (page 1 = null), so page 3 has pageCursor "c2" and prevCursors [null, "c1"]. Every navigation action
// (reset, sizeChanged, next, prev, toFirstPage) bumps `gen`; the component loads the new page for that gen.
const SINCE = "2026-11-19T09:00:00.000Z";
const state = (o: Partial<FeedState> = {}): FeedState =>
  ({
    trips: [t("a")],
    pageCursor: null,
    prevCursors: [],
    nextCursor: "c1",
    size: 10,
    gen: 0,
    city: undefined,
    since: SINCE,
    error: false,
    ...o,
  }) as FeedState;

describe("feedReducer reset", () => {
  it("sets the city and goes to page 1: clears the list and the cursor stack, bumps gen and the error", () => {
    const s = feedReducer(
      state({ gen: 3, error: true, pageCursor: "c2", prevCursors: [null, "c1"], nextCursor: "c3" }),
      { type: "reset", city: "Rome" },
    );
    expect(s.city).toBe("Rome");
    expect(s.trips).toEqual([]);
    expect(s.pageCursor).toBeNull();
    expect(s.prevCursors).toEqual([]);
    expect(s.nextCursor).toBeNull();
    expect(s.gen).toBe(4);
    expect(s.error).toBe(false);
  });

  it("keeps the page size and accepts undefined to clear the city filter", () => {
    const s = feedReducer(state({ city: "Rome", size: 20 }), { type: "reset", city: undefined });
    expect(s.city).toBeUndefined();
    expect(s.size).toBe(20);
  });
});

describe("feedReducer sizeChanged", () => {
  it("sets the size and goes back to page 1", () => {
    const s = feedReducer(state({ gen: 2, pageCursor: "c2", prevCursors: [null, "c1"], size: 10 }), { type: "sizeChanged", size: 50 });
    expect(s.size).toBe(50);
    expect(s.pageCursor).toBeNull();
    expect(s.prevCursors).toEqual([]);
    expect(s.gen).toBe(3);
  });
});

describe("feedReducer next / prev (cursor stack)", () => {
  it("next pushes the shown page's start cursor and moves to its nextCursor", () => {
    const s = feedReducer(state({ gen: 1, pageCursor: null, prevCursors: [], nextCursor: "c1" }), { type: "next" });
    expect(s.pageCursor).toBe("c1");
    expect(s.prevCursors).toEqual([null]);
    expect(s.gen).toBe(2);
  });

  it("next twice stacks both start cursors", () => {
    let s = feedReducer(state({ nextCursor: "c1" }), { type: "next" });
    s = feedReducer({ ...s, nextCursor: "c2" }, { type: "next" });
    expect(s.pageCursor).toBe("c2");
    expect(s.prevCursors).toEqual([null, "c1"]);
  });

  it("next does nothing on the last page (no nextCursor)", () => {
    const before = state({ nextCursor: null });
    expect(feedReducer(before, { type: "next" })).toEqual(before);
  });

  it("prev pops the stack and goes back to that page's start cursor", () => {
    const s = feedReducer(state({ gen: 4, pageCursor: "c2", prevCursors: [null, "c1"], nextCursor: "c3" }), { type: "prev" });
    expect(s.pageCursor).toBe("c1");
    expect(s.prevCursors).toEqual([null]);
    expect(s.gen).toBe(5);
  });

  it("prev from page 2 returns to page 1 (null cursor, empty stack)", () => {
    const s = feedReducer(state({ pageCursor: "c1", prevCursors: [null] }), { type: "prev" });
    expect(s.pageCursor).toBeNull();
    expect(s.prevCursors).toEqual([]);
  });

  it("prev does nothing on page 1", () => {
    const before = state({ pageCursor: null, prevCursors: [] });
    expect(feedReducer(before, { type: "prev" })).toEqual(before);
  });

  it("does not mutate the previous stack", () => {
    const prevCursors = [null];
    feedReducer(state({ pageCursor: "c1", prevCursors, nextCursor: "c2" }), { type: "next" });
    expect(prevCursors).toEqual([null]);
  });
});

describe("feedReducer toFirstPage", () => {
  it("goes to page 1, keeping the city and size, and bumps gen", () => {
    const s = feedReducer(
      state({ gen: 6, city: "Rome", size: 15, pageCursor: "c2", prevCursors: [null, "c1"], error: true }),
      { type: "toFirstPage" },
    );
    expect(s.pageCursor).toBeNull();
    expect(s.prevCursors).toEqual([]);
    expect(s.city).toBe("Rome");
    expect(s.size).toBe(15);
    expect(s.gen).toBe(7);
    expect(s.error).toBe(false);
  });
});

describe("feedReducer pageLoaded", () => {
  it("replaces the list and stores the next cursor", () => {
    const s = feedReducer(state({ gen: 2 }), { type: "pageLoaded", gen: 2, page: { trips: [t("b"), t("c")], nextCursor: "c2" } });
    expect(ids(s.trips)).toEqual(["b", "c"]);
    expect(s.nextCursor).toBe("c2");
  });

  it("has no next page when nextCursor is null", () => {
    const s = feedReducer(state({ gen: 2 }), { type: "pageLoaded", gen: 2, page: { trips: [t("b")], nextCursor: null } });
    expect(s.nextCursor).toBeNull();
  });

  it("ignores a page from a stale generation", () => {
    const before = state({ gen: 2 });
    const s = feedReducer(before, { type: "pageLoaded", gen: 1, page: { trips: [t("z")], nextCursor: null } });
    expect(s).toEqual(before);
  });

  it("clears a previous error", () => {
    const s = feedReducer(state({ gen: 2, error: true }), { type: "pageLoaded", gen: 2, page: { trips: [], nextCursor: null } });
    expect(s.error).toBe(false);
  });

  it("takes since from the response of page 1", () => {
    const s = feedReducer(state({ gen: 2, trips: [], pageCursor: null, prevCursors: [] }), {
      type: "pageLoaded",
      gen: 2,
      page: { trips: [t("b")], nextCursor: "c1", now: "2026-11-19T12:00:00.000Z" },
    });
    expect(s.since).toBe("2026-11-19T12:00:00.000Z");
  });

  it("never takes since from a later page, even when the list is empty", () => {
    const s = feedReducer(state({ gen: 2, trips: [], pageCursor: "c1", prevCursors: [null] }), {
      type: "pageLoaded",
      gen: 2,
      page: { trips: [t("b")], nextCursor: "c2", now: "2026-11-19T12:00:00.000Z" },
    });
    expect(s.since).toBe(SINCE);
  });

  it("keeps since when page 1 is shown again with the old trips still in the list", () => {
    const s = feedReducer(state({ gen: 2, pageCursor: null, prevCursors: [] }), {
      type: "pageLoaded",
      gen: 2,
      page: { trips: [t("b")], nextCursor: null },
    });
    expect(s.since).toBe(SINCE);
  });
});

// Refresh = call /api/feed/since for the toast and highlight, then toFirstPage; the page-1 load moves `since`.
describe("feedReducer tripPatched", () => {
  const patch = { viewerState: "requested", joined: 2 } as unknown as Partial<FeedTrip>;
  const patched = (id: string) => ({ type: "tripPatched", id, patch }) as unknown as Parameters<typeof feedReducer>[1];

  it("merges the patch into that trip only", () => {
    const s = feedReducer(state({ trips: [t("a"), t("b")] }), patched("b"));
    expect(s.trips[1]).toMatchObject({ id: "b", city: "Lisbon", joined: 2, viewerState: "requested" });
    expect(s.trips[0]).toEqual(t("a"));
  });

  it("leaves since, cursors, gen, size and error unchanged", () => {
    const before = state({ trips: [t("a")], gen: 5, error: true, pageCursor: "c2", prevCursors: [null, "c1"], nextCursor: "c3", size: 20 });
    const s = feedReducer(before, patched("a"));
    expect(s).toEqual({ ...before, trips: [{ ...t("a"), ...patch }] });
  });

  it("leaves the state unchanged for an unknown id", () => {
    const before = state({ trips: [t("a")] });
    expect(feedReducer(before, patched("zzz"))).toEqual(before);
  });

  it("does not mutate the previous state", () => {
    const before = state({ trips: [t("a")] });
    feedReducer(before, patched("a"));
    expect(before.trips[0]).toEqual(t("a"));
  });
});

describe("feedReducer failed", () => {
  it("sets error for the current generation", () => {
    expect(feedReducer(state({ gen: 2 }), { type: "failed", gen: 2 }).error).toBe(true);
  });

  it("ignores a stale generation", () => {
    expect(feedReducer(state({ gen: 2 }), { type: "failed", gen: 1 }).error).toBe(false);
  });
});

describe("feedReducer restore", () => {
  const snapshot = { city: "Rome", size: 20, pageCursor: "c2", prevCursors: [null, "c1"] as (string | null)[], since: "2026-11-18T08:00:00.000Z" };

  it("sets city, size, cursor stack and since, clears the list and bumps gen", () => {
    const s = feedReducer(state({ gen: 3, error: true, trips: [t("a")] }), { type: "restore", snapshot: { ...snapshot, savedAt: 1 } });
    expect(s).toMatchObject({ ...snapshot, trips: [], nextCursor: null, gen: 4, error: false });
  });

  it("a later page-1 pageLoaded moves since, a page-N load does not", () => {
    const restored = feedReducer(state(), { type: "restore", snapshot: { ...snapshot, savedAt: 1 } });
    const pageN = feedReducer(restored, { type: "pageLoaded", gen: restored.gen, page: { trips: [t("x")], nextCursor: null, now: "2026-12-01T00:00:00.000Z" } });
    expect(pageN.since).toBe(snapshot.since);
    const first = feedReducer(pageN, { type: "toFirstPage" });
    const loaded = feedReducer(first, { type: "pageLoaded", gen: first.gen, page: { trips: [t("y")], nextCursor: null, now: "2026-12-02T00:00:00.000Z" } });
    expect(loaded.since).toBe("2026-12-02T00:00:00.000Z");
  });
});

describe("feedReducer filters and total", () => {
  it("reset sets country and month and clears total", () => {
    const s = feedReducer(state({ total: 7 }), { type: "reset", city: undefined, country: "Italy", month: "2027-03" });
    expect(s.country).toBe("Italy");
    expect(s.month).toBe("2027-03");
    expect(s.total).toBeUndefined();
  });

  it("pageLoaded takes total from page 1 only and keeps it on later pages", () => {
    let s = feedReducer(state({ gen: 1, pageCursor: null }), { type: "pageLoaded", gen: 1, page: { trips: [t("a")], nextCursor: "c1", total: 12 } });
    expect(s.total).toBe(12);
    s = feedReducer({ ...s, gen: 2, pageCursor: "c1" }, { type: "pageLoaded", gen: 2, page: { trips: [t("b")], nextCursor: null, total: 99 } });
    expect(s.total).toBe(12);
  });

  it("restore carries the snapshot's filters and its total, never the replaced state's total", () => {
    const snapshot = { city: undefined, country: "Italy", month: "2027-03", total: 3, size: 10, pageCursor: "c1", prevCursors: [null], since: "2026-11-19T09:00:00.000Z", savedAt: 0 };
    const s = feedReducer(state({ total: 40 }), { type: "restore", snapshot });
    expect(s).toMatchObject({ country: "Italy", month: "2027-03", total: 3, pageCursor: "c1" });
    const unfiltered = feedReducer(state({ total: 40 }), { type: "restore", snapshot: { ...snapshot, country: undefined, month: undefined, total: undefined } });
    expect(unfiltered.total).toBeUndefined();
  });
});
