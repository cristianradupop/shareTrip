import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import { db } from "@/db/client";
import { account, auditEvents, session as sessionTable } from "@/db/schema";
import { passwordVerify, reset, send, state } from "../helpers";

const limit = vi.hoisted(() => ({
  consume: vi.fn(async (): Promise<{ allowed: true } | { allowed: false; retryAfterSeconds: number }> => ({ allowed: true })),
  clear: vi.fn(async () => undefined),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/db/client", async () => (await import("../helpers")).dbModule());
vi.mock("@/lib/auth", async () => (await import("../helpers")).authModule());
vi.mock("@/lib/password-limit", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/password-limit")>()),
  consumePasswordAttempt: limit.consume,
  clearPasswordAttempts: limit.clear,
}));

const route = await import("../../app/api/profile/password/route");
type Handler = (req: Request) => Promise<Response>;
const post = route.POST as Handler;

const OLD = "Old-Pass-123";
const NEW = "New-Pass-456";
const body = (over: object = {}) => ({ currentPassword: OLD, newPassword: NEW, confirmPassword: NEW, ...over });
const call = (b: unknown = body()) => post(send("POST", "/api/profile/password", b));
const events = () => state.inserts.filter((i) => i.table === auditEvents).map((i) => i.values as Record<string, unknown>);

// The fake db answers every select with state.result: a user-and-credential row that works for both lookups.
const row = (over: object = {}) => ({
  id: "profile-owner",
  name: "Jamie Traveler",
  email: "jamie@example.test",
  userId: "profile-owner",
  providerId: "credential",
  password: `hashed:${OLD}`,
  ...over,
});

beforeEach(() => {
  reset();
  limit.consume.mockReset();
  limit.consume.mockResolvedValue({ allowed: true });
  limit.clear.mockReset();
  limit.clear.mockResolvedValue(undefined);
  vi.stubEnv("BETTER_AUTH_URL", "https://app.example/some/path");
  state.session = {
    user: { id: "profile-owner", name: "Jamie Traveler", email: "jamie@example.test", role: "user" },
    session: { id: "session-1" },
  };
  state.result = [row()];
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("POST /api/profile/password refusals", () => {
  it("403 on a foreign Origin, before anything runs", async () => {
    const req = send("POST", "/api/profile/password", body());
    req.headers.set("origin", "https://evil.example");
    const res = await post(req);
    expect(res.status).toBe(403);
    expect(limit.consume).not.toHaveBeenCalled();
    expect(passwordVerify).not.toHaveBeenCalled();
    expect(state.updates).toHaveLength(0);
  });

  it("401 without a session", async () => {
    state.session = null;
    const res = await call();
    expect(res.status).toBe(401);
    expect(limit.consume).not.toHaveBeenCalled();
    expect(state.updates).toHaveLength(0);
  });

  it("415 for a non-JSON body", async () => {
    const req = new Request("http://app.test/api/profile/password", {
      method: "POST",
      headers: { "content-type": "text/plain", cookie: "better-auth.session_token=x" },
      body: "x",
    });
    const res = await post(req);
    expect(res.status).toBe(415);
    expect(state.updates).toHaveLength(0);
  });

  it.each([
    ["missing fields", {}],
    ["empty current password", body({ currentPassword: "" })],
    ["weak new password", body({ newPassword: "short", confirmPassword: "short" })],
    ["mismatched confirmation", body({ confirmPassword: "Other-Pass-789" })],
    ["new equal to current", body({ newPassword: OLD, confirmPassword: OLD })],
  ])("400 for %s, with no attempt counted and no writes", async (_label, b) => {
    const res = await call(b);
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ ok: false, error: expect.any(String) });
    expect(limit.consume).not.toHaveBeenCalled();
    expect(state.updates).toHaveLength(0);
    expect(state.deletes).toHaveLength(0);
    expect(events()).toHaveLength(0);
  });

  it("429 with Retry-After when the limiter refuses, without verifying", async () => {
    limit.consume.mockResolvedValue({ allowed: false, retryAfterSeconds: 42 });
    const res = await call();
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("42");
    expect(await res.json()).toEqual({ ok: false, error: "Too many attempts. Try again later." });
    expect(passwordVerify).not.toHaveBeenCalled();
    expect(state.updates).toHaveLength(0);
  });

  it("400 for a wrong current password and updates nothing", async () => {
    const res = await call(body({ currentPassword: "Wrong-Pass-999" }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ ok: false, error: "Current password is incorrect" });
    expect(limit.consume).toHaveBeenCalledWith("profile-owner");
    expect(limit.clear).not.toHaveBeenCalled();
    expect(state.updates).toHaveLength(0);
    expect(state.deletes).toHaveLength(0);
    expect(events()).toHaveLength(0);
  });

  it("400 when the account has no credential row", async () => {
    state.result = [];
    const res = await call();
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ ok: false, error: "This account has no password to change" });
    expect(state.updates).toHaveLength(0);
    expect(events()).toHaveLength(0);
  });
});

describe("POST /api/profile/password session cleanup", () => {
  it("deletes only the user's other sessions: filters by user id and excludes the current session", async () => {
    const res = await call();
    expect(res.status).toBe(200);
    const sessionDeletes = state.deleteWheres.filter((d) => d.table === sessionTable);
    expect(sessionDeletes).toHaveLength(1);
    const { sql, params } = new PgDialect().sqlToQuery(sessionDeletes[0].cond as never);
    expect(params).toEqual(expect.arrayContaining(["profile-owner", "session-1"]));
    expect(sql).toMatch(/"user_id"\s*=\s*\$/);
    expect(sql).toMatch(/"id"\s*<>\s*\$/);
    expect(sql).toContain(" and ");
  });
});

describe("POST /api/profile/password success", () => {
  it("hashes the new password into account, signs out other sessions, clears the limiter and audits", async () => {
    const res = await call();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(passwordVerify).toHaveBeenCalledWith({ password: OLD, hash: `hashed:${OLD}` });

    expect(state.updates).toContain(account);
    expect(state.sets).toContainEqual(expect.objectContaining({ password: `hashed:${NEW}` }));
    expect(state.deletes).toContain(sessionTable);
    expect(limit.clear).toHaveBeenCalledWith(expect.anything(), "profile-owner");

    expect(events()).toHaveLength(1);
    expect(events()[0]).toMatchObject({
      category: "account",
      action: "account.password_changed",
      actorId: "profile-owner",
      actorRole: "holder",
      subjectId: "profile-owner",
      changedFields: [],
    });
    const payload = JSON.stringify(events());
    expect(payload).not.toContain(OLD);
    expect(payload).not.toContain(NEW);
    expect(payload).not.toContain("hashed:");
  });

  it("returns 500 and records no event when the transaction fails", async () => {
    vi.spyOn(db, "transaction").mockRejectedValue(new Error("db down"));
    const res = await call();
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ ok: false, error: "Could not change the password" });
    expect(events()).toHaveLength(0);
    expect(limit.clear).not.toHaveBeenCalled();
  });
});
