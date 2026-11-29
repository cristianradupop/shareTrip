import { describe, expect, it } from "vitest";
import { pagingHref } from "./pagination";

const params = (href: string) => new URL(href, "http://x.test").searchParams;

describe("pagingHref", () => {
  it("keeps q and status and sets both page and size", () => {
    const href = pagingHref("/admin/trips", "?q=lisbon&status=full", { page: 3, size: 20 });
    expect(href.startsWith("/admin/trips?")).toBe(true);
    const p = params(href);
    expect(p.get("q")).toBe("lisbon");
    expect(p.get("status")).toBe("full");
    expect(p.get("page")).toBe("3");
    expect(p.get("size")).toBe("20");
  });

  it("replaces an existing page and size instead of duplicating them", () => {
    const p = params(pagingHref("/admin", "page=2&size=15&q=a", { page: 4, size: 50 }));
    expect(p.getAll("page")).toEqual(["4"]);
    expect(p.getAll("size")).toEqual(["50"]);
    expect(p.get("q")).toBe("a");
  });

  it("accepts a search string without the leading ?, or an empty one", () => {
    expect(params(pagingHref("/x", "", { page: 1, size: 10 })).toString()).toBe("page=1&size=10");
    expect(params(pagingHref("/x", "q=a", { page: 1, size: 10 })).get("q")).toBe("a");
  });

  it("a size change goes to page 1 when the caller passes page 1", () => {
    const p = params(pagingHref("/organizer/trips", "?page=5&size=10", { page: 1, size: 50 }));
    expect(p.get("page")).toBe("1");
    expect(p.get("size")).toBe("50");
  });

  it("encodes special characters so they round-trip", () => {
    expect(params(pagingHref("/admin", `?q=${encodeURIComponent("50% & co")}`, { page: 2, size: 10 })).get("q")).toBe("50% & co");
  });
});
