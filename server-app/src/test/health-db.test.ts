import { beforeEach, describe, expect, it, vi } from "vitest";

const execute = vi.fn();
vi.mock("@/db/client", () => ({ db: { execute } }));

const { GET } = await import("../app/api/health/db/route");

describe("GET /api/health/db", () => {
  beforeEach(() => {
    execute.mockReset();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("answers 200 when the database answers", async () => {
    execute.mockResolvedValue([{ "?column?": 1 }]);
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok", db: "up" });
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("answers 503 without the error text when the database fails", async () => {
    execute.mockRejectedValue(new Error("password authentication failed for user secret_user"));
    const res = await GET();
    expect(res.status).toBe(503);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ status: "degraded", db: "down" });
    expect(text).not.toContain("secret_user");
  });

  it("answers 503 when the database does not answer in time", async () => {
    vi.useFakeTimers();
    execute.mockReturnValue(new Promise(() => {}));
    const pending = GET();
    await vi.advanceTimersByTimeAsync(3000);
    const res = await pending;
    vi.useRealTimers();
    expect(res.status).toBe(503);
  });
});
