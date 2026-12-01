import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

vi.mock("next/headers", () => ({
  cookies: async () => ({ toString: () => "better-auth.session_token=abc123" }),
}));

// React's cache() is a passthrough outside a request: stand in a memoizer so the per-request dedupe is testable.
vi.mock("react", async (orig) => {
  const actual = await orig<typeof import("react")>();
  return {
    ...actual,
    cache: <T extends (...a: never[]) => unknown>(fn: T) => {
      let hit: ReturnType<T> | undefined;
      return ((...a: Parameters<T>) => (hit ??= fn(...a) as ReturnType<T>)) as T;
    },
  };
});

const fetchMock = vi.fn(async (..._args: unknown[]) => Response.json({ unreadTotal: 3, hasSent: true }));

beforeEach(() => {
  vi.resetModules();
  fetchMock.mockClear();
  fetchMock.mockImplementation(async () => Response.json({ unreadTotal: 3, hasSent: true }));
  vi.stubEnv("SERVER_APP_URL", "http://server-app.test");
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("getUnread", () => {
  it("GETs /api/conversations/unread on server-app and forwards the cookie", async () => {
    const { getUnread } = await import("./unread");
    expect(await getUnread()).toEqual({ unreadTotal: 3, hasSent: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string | URL, RequestInit];
    expect(String(url)).toBe("http://server-app.test/api/conversations/unread");
    expect(new Headers(init.headers).get("cookie")).toContain("better-auth.session_token=abc123");
  });

  it("makes one fetch for two calls in the same request", async () => {
    const { getUnread } = await import("./unread");
    await Promise.all([getUnread(), getUnread()]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("rejects when server-app answers 500", async () => {
    fetchMock.mockImplementation(async () => new Response("boom", { status: 500 }));
    const { getUnread } = await import("./unread");
    await expect(getUnread()).rejects.toThrow(/500/);
  });
});
