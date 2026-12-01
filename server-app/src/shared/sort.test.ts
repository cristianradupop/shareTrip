import { describe, expect, it } from "vitest";
import { SORT_DIRS, parseSort } from "./sort";
import * as shared from "./index";

describe("parseSort", () => {
  it("lists the two directions", () => {
    expect([...SORT_DIRS]).toEqual(["asc", "desc"]);
  });

  it.each(["asc", "desc"])("passes %s through", (v) => {
    expect(parseSort(v)).toBe(v);
  });

  it.each(["ASC", "Desc", "", " asc", "name", "newest"])("gives undefined for %j", (v) => {
    expect(parseSort(v)).toBeUndefined();
  });

  it("gives undefined for null and undefined", () => {
    expect(parseSort(null)).toBeUndefined();
    expect(parseSort(undefined)).toBeUndefined();
  });

  it("is re-exported from the shared index", () => {
    expect(shared.parseSort).toBe(parseSort);
  });
});
