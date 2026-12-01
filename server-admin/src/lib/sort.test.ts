import { describe, expect, it } from "vitest";
import { sortHref } from "./sort";

describe("sortHref", () => {
  it("sets asc when no sort is active", () => {
    expect(sortHref("/admin", "", "asc")).toBe("/admin?sort=asc");
  });

  it("clicking the active arrow clears the sort and returns the bare path", () => {
    expect(sortHref("/admin", "?sort=asc", "asc")).toBe("/admin");
    expect(sortHref("/admin", "sort=desc", "desc")).toBe("/admin");
  });

  it("clicking the other arrow switches direction", () => {
    expect(sortHref("/admin/trips", "?sort=asc", "desc")).toBe("/admin/trips?sort=desc");
  });

  it("drops page", () => {
    expect(sortHref("/admin", "?page=4&sort=asc", "desc")).toBe("/admin?sort=desc");
    expect(sortHref("/admin", "?page=4", "asc")).toBe("/admin?sort=asc");
  });

  it("keeps q, status and size", () => {
    const href = sortHref("/admin/trips", "?q=lisbon&status=full&size=20&page=2", "asc");
    const u = new URL(href, "http://x");
    expect(u.pathname).toBe("/admin/trips");
    expect(Object.fromEntries(u.searchParams)).toEqual({ q: "lisbon", status: "full", size: "20", sort: "asc" });
  });

  it("keeps the other params when the sort is cleared and drops page", () => {
    const href = sortHref("/admin", "?q=ana&page=3&sort=desc", "desc");
    expect(href).toBe("/admin?q=ana");
  });

  it("returns the bare path when clearing leaves nothing but page", () => {
    expect(sortHref("/admin", "?page=3&sort=asc", "asc")).toBe("/admin");
  });
});
