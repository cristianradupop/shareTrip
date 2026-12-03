import { beforeEach, describe, expect, it, vi } from "vitest";
import { contactMessages } from "@/db/schema";
import { reset, state } from "../helpers";

vi.mock("server-only", () => ({}));
vi.mock("@/db/client", async () => (await import("../helpers")).dbModule());
vi.mock("@/lib/auth", async () => (await import("../helpers")).authModule());
const limit = vi.hoisted(() => vi.fn());
vi.mock("@/lib/contact-limit", () => ({ consumeContactAttempt: limit }));
// after() callbacks are collected, never run by the framework: the test runs them when it wants to.
const sched = vi.hoisted(() => ({ callbacks: [] as Array<() => unknown> }));
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: (cb: () => unknown) => {
    sched.callbacks.push(cb);
  },
}));
const notify = vi.hoisted(() => vi.fn(async (_m: unknown) => undefined));
vi.mock("@/lib/contact-notify", () => ({ notifyContactMessage: notify }));

const { POST } = (await import("../../app/api/contact/route")) as { POST: (r: Request) => Promise<Response> };

const VALID = { name: "Ana Pop", email: "ana@example.com", topic: "trips", message: "I have a question about a trip." };

function req(body: unknown = VALID, headers: Record<string, string> = {}) {
  return new Request("http://app.test/api/contact", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.9", ...headers },
    body: JSON.stringify(body),
  });
}
const contactInserts = () => state.inserts.filter((i) => i.table === contactMessages);

beforeEach(() => {
  reset();
  limit.mockReset();
  limit.mockResolvedValue({ allowed: true });
  sched.callbacks.length = 0;
  notify.mockClear();
  vi.stubEnv("BETTER_AUTH_URL", "http://app.test");
  state.result = [{ salt: "daily-salt" }];
});

describe("POST /api/contact", () => {
  it("403 for a foreign Origin", async () => {
    const res = await POST(req(VALID, { origin: "https://evil.example" }));
    expect(res.status).toBe(403);
    expect(contactInserts()).toHaveLength(0);
  });

  it("415 when the body is not JSON", async () => {
    const res = await POST(req(VALID, { "content-type": "text/plain" }));
    expect(res.status).toBe(415);
    expect(contactInserts()).toHaveLength(0);
  });

  it.each([
    ["name missing", { ...VALID, name: "  " }],
    ["name too long", { ...VALID, name: "x".repeat(81) }],
    ["email invalid", { ...VALID, email: "not-an-email" }],
    ["email too long", { ...VALID, email: `${"a".repeat(250)}@example.com` }],
    ["topic unknown", { ...VALID, topic: "spam" }],
    ["message too short", { ...VALID, message: "short" }],
    ["message too long", { ...VALID, message: "x".repeat(2001) }],
  ])("400 with a message when %s", async (_n, body) => {
    const res = await POST(req(body));
    expect(res.status).toBe(400);
    const json = (await res.json()) as { ok: boolean; error: string };
    expect(json.ok).toBe(false);
    expect(json.error.length).toBeGreaterThan(0);
    expect(contactInserts()).toHaveLength(0);
  });

  it("204 and nothing stored when the honeypot is filled", async () => {
    const res = await POST(req({ ...VALID, website: "http://spam.example" }));
    expect(res.status).toBe(204);
    expect(contactInserts()).toHaveLength(0);
    expect(limit).not.toHaveBeenCalled();
  });

  it("204 for a filled honeypot even when the other fields are invalid", async () => {
    const res = await POST(req({ name: "", email: "x", topic: "spam", message: "", website: "http://spam.example" }));
    expect(res.status).toBe(204);
    expect(contactInserts()).toHaveLength(0);
    expect(limit).not.toHaveBeenCalled();
  });

  it("413 when the content-length is over 16 KB", async () => {
    const res = await POST(req(VALID, { "content-length": "16385" }));
    expect(res.status).toBe(413);
    expect(contactInserts()).toHaveLength(0);
  });

  it("413 when the body is over 16 KB without a content-length", async () => {
    const res = await POST(req({ ...VALID, message: "x".repeat(17000) }));
    expect(res.status).toBe(413);
    expect(contactInserts()).toHaveLength(0);
    expect(limit).not.toHaveBeenCalled();
  });

  it("429 when the rate limit is exceeded", async () => {
    limit.mockResolvedValue({ allowed: false, retryAfterSeconds: 120 });
    const res = await POST(req());
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("120");
    expect(await res.json()).toEqual({ ok: false, error: "Too many messages. Try again later." });
    expect(contactInserts()).toHaveLength(0);
  });

  it("201 stores the trimmed payload without the honeypot", async () => {
    const res = await POST(req({ ...VALID, name: "  Ana Pop  ", website: "" }));
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ ok: true });
    expect(contactInserts()).toHaveLength(1);
    expect(contactInserts()[0].values).toEqual({ ...VALID });
  });

  it("emails the saved message only after the response, and only on success", async () => {
    await POST(req());
    expect(notify).not.toHaveBeenCalled();
    expect(sched.callbacks).toHaveLength(1);
    await sched.callbacks[0]();
    expect(notify).toHaveBeenCalledWith({ ...VALID });

    sched.callbacks.length = 0;
    limit.mockResolvedValue({ allowed: false, retryAfterSeconds: 60 });
    await POST(req());
    await POST(req({ ...VALID, website: "bot" }));
    await POST(req({ ...VALID, email: "nope" }));
    expect(sched.callbacks).toHaveLength(0);
  });
});
