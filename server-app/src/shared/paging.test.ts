import { describe, expect, it } from "vitest";
import {
  LIST_MAX_LIMIT,
  LIST_MAX_PAGE,
  LIST_PAGE_SIZE,
  pageInfo,
  parsePaging,
  parseWhen,
} from "./paging";

const sp = (q: string) => new URLSearchParams(q);

describe("paging constants", () => {
  it("uses 12, 100 and 10000", () => {
    expect(LIST_PAGE_SIZE).toBe(12);
    expect(LIST_MAX_LIMIT).toBe(100);
    expect(LIST_MAX_PAGE).toBe(10_000);
  });
});

describe("parsePaging", () => {
  it("defaults to page 1, limit 12", () => {
    expect(parsePaging(sp(""))).toEqual({ page: 1, limit: 12 });
  });
  it("reads page and limit", () => {
    expect(parsePaging(sp("page=3&limit=20"))).toEqual({ page: 3, limit: 20 });
    expect(parsePaging(sp("page=2"))).toEqual({ page: 2, limit: 12 });
  });
  it("caps the limit at 100", () => {
    expect(parsePaging(sp("limit=500")).limit).toBe(100);
    expect(parsePaging(sp("limit=100")).limit).toBe(100);
  });
  it("caps the page at 10000", () => {
    expect(parsePaging(sp("page=10000")).page).toBe(10_000);
    expect(parsePaging(sp("page=99999999")).page).toBe(10_000);
  });
  it.each(["0", "-1", "-5", "abc", "", "NaN"])("invalid page %j gives 1", (v) => {
    expect(parsePaging(sp(`page=${v}`)).page).toBe(1);
  });
  it.each(["0", "-1", "abc", "", "NaN"])("invalid limit %j gives 12", (v) => {
    expect(parsePaging(sp(`limit=${v}`)).limit).toBe(12);
  });
});

describe("pageInfo", () => {
  it("pageCount for total 0, 12 and 13 is 1, 1, 2", () => {
    expect(pageInfo(0, 1, 12).pageCount).toBe(1);
    expect(pageInfo(12, 1, 12).pageCount).toBe(1);
    expect(pageInfo(13, 1, 12).pageCount).toBe(2);
  });
  it("carries total, page and limit", () => {
    expect(pageInfo(30, 2, 12)).toEqual({ total: 30, page: 2, limit: 12, pageCount: 3 });
  });
  it("a page past the end keeps total and pageCount", () => {
    expect(pageInfo(5, 9, 12)).toEqual({ total: 5, page: 9, limit: 12, pageCount: 1 });
  });
});

describe("parseWhen", () => {
  it("defaults to upcoming", () => {
    expect(parseWhen(null)).toBe("upcoming");
    expect(parseWhen(undefined)).toBe("upcoming");
    expect(parseWhen("")).toBe("upcoming");
    expect(parseWhen("nonsense")).toBe("upcoming");
  });
  it("accepts upcoming and past", () => {
    expect(parseWhen("upcoming")).toBe("upcoming");
    expect(parseWhen("past")).toBe("past");
  });
});
