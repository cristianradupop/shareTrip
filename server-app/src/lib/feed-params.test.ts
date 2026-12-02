import { describe, expect, it } from "vitest";
import { encodeFeedCursor, feedViewer, parseFeedCity, parseFeedCountry, parseFeedCursor, parseFeedMonth } from "./feed-params";

const TS = "2026-11-19T10:20:30.123456";
const ID = "3f2b8c1e-5d4a-4e6f-9a7b-0c1d2e3f4a5b";

describe("feed cursor", () => {
  it("round-trips a microsecond timestamp and a uuid", () => {
    expect(parseFeedCursor(encodeFeedCursor(TS, ID))).toEqual({ ts: TS, id: ID });
  });

  it("keeps trailing zeros of the microseconds", () => {
    const ts = "2026-11-19T10:20:30.100000";
    expect(parseFeedCursor(encodeFeedCursor(ts, ID))).toEqual({ ts, id: ID });
  });

  it.each([
    ["the old date|id format", `2026-11-19|${ID}`],
    ["a millisecond-only timestamp", `2026-11-19T10:20:30.123|${ID}`],
    ["an ISO string with Z", `2026-11-19T10:20:30.123456Z|${ID}`],
    ["a bad uuid", `${TS}|not-a-uuid`],
    ["a missing id", `${TS}|`],
    ["an empty string", ""],
    ["SQL in the id", `${TS}|' OR 1=1 --`],
    ["SQL in the timestamp", `2026-11-19'; DROP TABLE trips; --|${ID}`],
  ])("rejects %s", (_label, raw) => {
    expect(parseFeedCursor(raw)).toBeNull();
  });

  it("rejects null and undefined", () => {
    expect(parseFeedCursor(null)).toBeNull();
    expect(parseFeedCursor(undefined)).toBeNull();
  });
});

describe("feedViewer gender", () => {
  it.each(["male", "female", "unspecified"])("keeps %s", (gender) => {
    expect(feedViewer({ id: "u1", gender })).toEqual({ id: "u1", gender });
  });

  it.each(["mixed", "", undefined, 3])("maps %j to null", (gender) => {
    expect(feedViewer({ id: "u1", gender })).toEqual({ id: "u1", gender: null });
  });
});

describe("parseFeedCity", () => {
  it("returns the trimmed city", () => {
    expect(parseFeedCity("  Lisbon ")).toEqual({ ok: true, city: "Lisbon" });
  });

  it("treats null, undefined, empty and blank as no filter", () => {
    expect(parseFeedCity(null)).toEqual({ ok: true, city: undefined });
    expect(parseFeedCity(undefined)).toEqual({ ok: true, city: undefined });
    expect(parseFeedCity("")).toEqual({ ok: true, city: undefined });
    expect(parseFeedCity("   ")).toEqual({ ok: true, city: undefined });
  });

  it("accepts exactly 100 characters and rejects 101", () => {
    expect(parseFeedCity("a".repeat(100))).toEqual({ ok: true, city: "a".repeat(100) });
    expect(parseFeedCity("a".repeat(101))).toEqual({ ok: false });
  });

  it("measures the length after trimming", () => {
    expect(parseFeedCity(` ${"a".repeat(100)} `)).toEqual({ ok: true, city: "a".repeat(100) });
  });
});

describe("parseFeedCountry", () => {
  it("returns the trimmed country", () => {
    expect(parseFeedCountry("  Portugal ")).toEqual({ ok: true, country: "Portugal" });
  });

  it("treats null, undefined and blank as no filter", () => {
    expect(parseFeedCountry(null)).toEqual({ ok: true, country: undefined });
    expect(parseFeedCountry(undefined)).toEqual({ ok: true, country: undefined });
    expect(parseFeedCountry("   ")).toEqual({ ok: true, country: undefined });
  });

  it("accepts exactly 100 characters and rejects 101", () => {
    expect(parseFeedCountry("a".repeat(100))).toEqual({ ok: true, country: "a".repeat(100) });
    expect(parseFeedCountry("a".repeat(101))).toEqual({ ok: false });
  });
});

describe("parseFeedMonth", () => {
  it("returns the first and last day of the month", () => {
    expect(parseFeedMonth("2026-12")).toEqual({ ok: true, month: { first: "2026-12-01", last: "2026-12-31" } });
    expect(parseFeedMonth("2026-04")).toEqual({ ok: true, month: { first: "2026-04-01", last: "2026-04-30" } });
  });

  it("knows leap years", () => {
    expect(parseFeedMonth("2028-02")).toEqual({ ok: true, month: { first: "2028-02-01", last: "2028-02-29" } });
    expect(parseFeedMonth("2027-02")).toEqual({ ok: true, month: { first: "2027-02-01", last: "2027-02-28" } });
    expect(parseFeedMonth("2100-02")).toEqual({ ok: true, month: { first: "2100-02-01", last: "2100-02-28" } });
  });

  it("treats null, undefined and empty as no filter", () => {
    expect(parseFeedMonth(null)).toEqual({ ok: true, month: undefined });
    expect(parseFeedMonth(undefined)).toEqual({ ok: true, month: undefined });
    expect(parseFeedMonth("")).toEqual({ ok: true, month: undefined });
  });

  it.each(["2026-00", "2026-13", "2026-1", "26-12", "2026-12-01", "abcd-ef", "1999-12", "2101-01", " 2026-12", "2026/12"])(
    "rejects %j",
    (raw) => {
      expect(parseFeedMonth(raw)).toEqual({ ok: false });
    },
  );

  it("accepts the year range ends", () => {
    expect(parseFeedMonth("2000-01")).toMatchObject({ ok: true });
    expect(parseFeedMonth("2100-12")).toMatchObject({ ok: true });
  });
});
