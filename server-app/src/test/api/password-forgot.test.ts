import { beforeEach, describe, expect, it, vi } from "vitest";
import { reset, send } from "../helpers";

// after() callbacks are collected, never run by the framework: the test runs them when it wants to.
const sched = vi.hoisted(() => ({ callbacks: [] as Array<() => unknown> }));
const limit = vi.hoisted(() => ({ consume: vi.fn(async (_req: Request, _email: string) => true) }));
const deliver = vi.hoisted(() => ({ fn: vi.fn(async (_email: string) => undefined) }));

vi.mock("server-only", () => ({}));
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: (cb: () => unknown) => {
    sched.callbacks.push(cb);
  },
}));
vi.mock("@/db/client", async () => (await import("../helpers")).dbModule());
vi.mock("@/lib/auth", async () => (await import("../helpers")).authModule());
vi.mock("nodemailer", () => ({ default: { createTransport: vi.fn() }, createTransport: vi.fn() }));
vi.mock("@/lib/reset-limit", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/reset-limit")>()),
  consumeResetAttempt: limit.consume,
}));
vi.mock("@/lib/password-reset", () => ({ deliverResetLink: deliver.fn }));

const route = await import("../../app/api/password/forgot/route");
type Handler = (req: Request) => Promise<Response>;
const post = route.POST as Handler;
const call = (b: unknown = { email: "alex@example.test" }) => post(send("POST", "/api/password/forgot", b));

beforeEach(() => {
  reset();
  sched.callbacks.length = 0;
  limit.consume.mockReset();
  limit.consume.mockResolvedValue(true);
  deliver.fn.mockReset();
  deliver.fn.mockResolvedValue(undefined);
  vi.stubEnv("BETTER_AUTH_URL", "https://app.example/some/path");
});

describe("POST /api/password/forgot", () => {
  it("answers 200 {ok:true} and schedules the delivery without running it", async () => {
    const res = await call();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(limit.consume).toHaveBeenCalledWith(expect.any(Request), "alex@example.test");
    expect(sched.callbacks).toHaveLength(1);
    expect(deliver.fn).not.toHaveBeenCalled();
    await sched.callbacks[0]();
    expect(deliver.fn).toHaveBeenCalledWith("alex@example.test");
  });

  it("answers the same body for a known and an unknown address (the handler never looks the user up)", async () => {
    const a = await call({ email: "known@example.test" });
    const b = await call({ email: "unknown@example.test" });
    expect(a.status).toBe(b.status);
    expect(await a.json()).toEqual(await b.json());
  });

  it("is not slowed by a slow delivery: the response resolves while the callback is still pending", async () => {
    deliver.fn.mockReturnValue(new Promise(() => undefined));
    const res = await call();
    expect(res.status).toBe(200);
  });

  it("past a limit it still answers the same 200 body, and schedules nothing", async () => {
    limit.consume.mockResolvedValue(false);
    const res = await call();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(sched.callbacks).toHaveLength(0);
    expect(deliver.fn).not.toHaveBeenCalled();
  });

  it("403 on a foreign Origin, before the limiter or anything else", async () => {
    const req = send("POST", "/api/password/forgot", { email: "alex@example.test" });
    req.headers.set("origin", "https://evil.example");
    const res = await post(req);
    expect(res.status).toBe(403);
    expect(limit.consume).not.toHaveBeenCalled();
    expect(sched.callbacks).toHaveLength(0);
  });

  it("415 for a non-JSON body", async () => {
    const req = new Request("http://app.test/api/password/forgot", {
      method: "POST",
      headers: { "content-type": "text/plain" },
      body: "alex@example.test",
    });
    const res = await post(req);
    expect(res.status).toBe(415);
    expect(limit.consume).not.toHaveBeenCalled();
    expect(sched.callbacks).toHaveLength(0);
  });

  it.each([
    ["missing email", {}],
    ["not an email", { email: "nope" }],
    ["empty", { email: "" }],
  ])("400 for %s, with no attempt counted and nothing scheduled", async (_l, b) => {
    const res = await call(b);
    expect(res.status).toBe(400);
    expect(limit.consume).not.toHaveBeenCalled();
    expect(sched.callbacks).toHaveLength(0);
  });
});
