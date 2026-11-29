import { describe, expect, it } from "vitest";
import { DEFAULT_PAGE_SIZE, MAX_PAGE, PAGE_SIZES, pageMeta, parsePaging } from "./pagination";

describe("constants", () => {
  it("allows 10, 15, 20 and 50, default 10, at most 10000 pages", () => {
    expect([...PAGE_SIZES]).toEqual([10, 15, 20, 50]);
    expect(DEFAULT_PAGE_SIZE).toBe(10);
    expect(MAX_PAGE).toBe(10_000);
  });
});

describe("parsePaging size", () => {
  it.each([["7"], ["abc"], [""], [null], [undefined], ["51"], ["010"], ["10.5"], ["-10"], ["1e1"]])(
    "%j falls back to 10",
    (size) => {
      expect(parsePaging("1", size).size).toBe(10);
    },
  );

  it.each([["10", 10], ["15", 15], ["20", 20], ["50", 50]])("%s is accepted", (size, want) => {
    expect(parsePaging("1", size).size).toBe(want);
  });
});

describe("parsePaging page", () => {
  it.each([["0"], ["-1"], ["x"], ["2abc"], ["1.5"], [""], [null], [undefined], [" 2"]])("%j gives page 1", (page) => {
    expect(parsePaging(page, "10").page).toBe(1);
  });

  it("keeps a valid page", () => {
    expect(parsePaging("3", "15")).toEqual({ page: 3, size: 15 });
  });

  it("caps a huge page at 10000, also beyond the safe integer range", () => {
    expect(parsePaging("99999999999", null).page).toBe(10_000);
    expect(parsePaging("9".repeat(40), null).page).toBe(10_000);
  });

  it("defaults to page 1, size 10", () => {
    expect(parsePaging(null, null)).toEqual({ page: 1, size: 10 });
  });
});

describe("pageMeta", () => {
  it("computes the page count", () => {
    expect(pageMeta(1, 10, 25)).toEqual({ page: 1, size: 10, total: 25, pages: 3 });
    expect(pageMeta(2, 10, 20)).toEqual({ page: 2, size: 10, total: 20, pages: 2 });
  });

  it("clamps a page past the end to the last page", () => {
    expect(pageMeta(99, 10, 25)).toMatchObject({ page: 3, pages: 3 });
  });

  it("gives page 1 of 1 for an empty list", () => {
    expect(pageMeta(5, 20, 0)).toEqual({ page: 1, size: 20, total: 0, pages: 1 });
  });
});
