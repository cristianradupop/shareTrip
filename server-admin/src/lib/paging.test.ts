import { describe, expect, it } from "vitest";
import { pageHref, pageWindow, parsePageParam } from "./paging";

describe("parsePageParam", () => {
  it("missing gives 1", () => expect(parsePageParam(undefined)).toBe(1));
  it("a positive integer is returned", () => {
    expect(parsePageParam("1")).toBe(1);
    expect(parsePageParam("7")).toBe(7);
    expect(parsePageParam("10000")).toBe(10_000);
  });
  it.each(["0", "-1", "abc", "2.5", "", "10001"])("%j gives null", (v) => {
    expect(parsePageParam(v)).toBeNull();
  });
  it("an array gives null", () => expect(parsePageParam(["1", "2"])).toBeNull());
});

describe("pageHref", () => {
  it("omits page=1 and when=upcoming", () => {
    expect(pageHref("/joiner/trips", { page: 1 })).toBe("/joiner/trips");
    expect(pageHref("/joiner/trips", { page: 1, when: "upcoming" })).toBe("/joiner/trips");
  });
  it("includes page and when when they are not defaults", () => {
    expect(pageHref("/joiner/trips", { page: 2 })).toBe("/joiner/trips?page=2");
    expect(pageHref("/joiner/trips", { page: 1, when: "past" })).toBe("/joiner/trips?when=past");
    const q = new URLSearchParams(pageHref("/joiner/trips", { page: 3, when: "past" }).split("?")[1]);
    expect(q.get("page")).toBe("3");
    expect(q.get("when")).toBe("past");
  });
});

describe("pageWindow", () => {
  it("one page", () => expect(pageWindow(1, 1)).toEqual([1]));
  it("few pages are all listed", () => expect(pageWindow(2, 4)).toEqual([1, 2, 3, 4]));
  it("first page of many ends with the last page and a gap", () => {
    const w = pageWindow(1, 50);
    expect(w[0]).toBe(1);
    expect(w).toContain("gap");
    expect(w[w.length - 1]).toBe(50);
  });
  it("last page of many starts with 1 and a gap and contains the current page", () => {
    const w = pageWindow(50, 50);
    expect(w[0]).toBe(1);
    expect(w).toContain("gap");
    expect(w[w.length - 1]).toBe(50);
  });
  it("middle page contains neighbours and no duplicate numbers", () => {
    const w = pageWindow(25, 50);
    expect(w).toEqual(expect.arrayContaining([1, 24, 25, 26, 50]));
    const nums = w.filter((x): x is number => x !== "gap");
    expect(new Set(nums).size).toBe(nums.length);
    expect(nums).toEqual([...nums].sort((a, b) => a - b));
  });
});
