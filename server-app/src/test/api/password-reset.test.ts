import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RESET_LINK_INVALID } from "@/lib/validators";
import { reset, send } from "../helpers";

const data = vi.hoisted(() => ({
  isResetTokenValid: vi.fn(async (_hash: string) => true),
  resetPasswordWithToken: vi.fn(
    async (_hash: string, _pw: string): Promise<{ id: string; name: string; email: string } | null> => ({
      id: "u-1",
      name: "Jamie Traveler",
      email: "jamie@example.test",
    }),
  ),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/db/client", async () => (await import("../helpers")).dbModule());
vi.mock("@/lib/auth", async () => (await import("../helpers")).authModule());
vi.mock("@/data/password-reset", () => data);

const resetRoute = await import("../../app/api/password/reset/route");
const checkRoute = await import("../../app/api/password/check/route");
type Handler = (req: Request) => Promise<Response>;

const TOKEN = "Tok3n_-".repeat(6) + "Abcdefghi".slice(0, 1);
const NEW = "New-Pass-456";
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const body = (over: object = {}) => ({ token: TOKEN, newPassword: NEW, confirmPassword: NEW, ...over });
const callReset = (b: unknown = body()) => (resetRoute.POST as Handler)(send("POST", "/api/password/reset", b));
const callCheck = (b: unknown = { token: TOKEN }) => (checkRoute.POST as Handler)(send("POST", "/api/password/check", b));

beforeEach(() => {
  reset();
  data.isResetTokenValid.mockReset();
  data.isResetTokenValid.mockResolvedValue(true);
  data.resetPasswordWithToken.mockReset();
  data.resetPasswordWithToken.mockResolvedValue({ id: "u-1", name: "Jamie Traveler", email: "jamie@example.test" });
  vi.stubEnv("BETTER_AUTH_URL", "https://app.example/some/path");
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("test token shape", () => {
  it("is 43 chars of base64url", () => {
    expect(TOKEN).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });
});

describe("POST /api/password/reset refusals", () => {
  it("403 on a foreign Origin, before the data layer", async () => {
    const req = send("POST", "/api/password/reset", body());
    req.headers.set("origin", "https://evil.example");
    const res = await (resetRoute.POST as Handler)(req);
    expect(res.status).toBe(403);
    expect(data.resetPasswordWithToken).not.toHaveBeenCalled();
  });

  it("415 for a non-JSON body", async () => {
    const req = new Request("http://app.test/api/password/reset", {
      method: "POST",
      headers: { "content-type": "text/plain" },
      body: "x",
    });
    const res = await (resetRoute.POST as Handler)(req);
    expect(res.status).toBe(415);
    expect(data.resetPasswordWithToken).not.toHaveBeenCalled();
  });

  it.each([
    ["a weak password", body({ newPassword: "short", confirmPassword: "short" })],
    ["a mismatched confirmation", body({ confirmPassword: "Other-Pass-789" })],
    ["missing fields", {}],
  ])("400 with a rule message for %s, and the data layer is not called", async (_l, b) => {
    const res = await callReset(b);
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ ok: false, error: expect.any(String) });
    expect(data.resetPasswordWithToken).not.toHaveBeenCalled();
  });

  it("400 'Passwords do not match' for a mismatched confirmation", async () => {
    const res = await callReset(body({ confirmPassword: "Other-Pass-789" }));
    expect(await res.json()).toEqual({ ok: false, error: "Passwords do not match" });
  });

  it("400 RESET_LINK_INVALID for a malformed token, without touching the data layer", async () => {
    const res = await callReset(body({ token: "short" }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ ok: false, error: RESET_LINK_INVALID });
    expect(data.resetPasswordWithToken).not.toHaveBeenCalled();
  });

  it("400 RESET_LINK_INVALID when the token is unknown, used or expired (data returns null)", async () => {
    data.resetPasswordWithToken.mockResolvedValue(null);
    const res = await callReset();
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ ok: false, error: RESET_LINK_INVALID });
  });
});

describe("POST /api/password/reset success and failure", () => {
  it("hashes the token with SHA-256 and the new password with Better Auth's hasher, then answers 200", async () => {
    const res = await callReset();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(data.resetPasswordWithToken).toHaveBeenCalledTimes(1);
    expect(data.resetPasswordWithToken).toHaveBeenCalledWith(sha(TOKEN), `hashed:${NEW}`);
  });

  it("400 RESET_LINK_INVALID for a well-formed but invalid token, without hashing the password", async () => {
    data.isResetTokenValid.mockResolvedValue(false);
    const { auth } = await import("@/lib/auth");
    const hash = vi.spyOn((await auth.$context).password, "hash");
    const res = await callReset();
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ ok: false, error: RESET_LINK_INVALID });
    expect(hash).not.toHaveBeenCalled();
    expect(data.resetPasswordWithToken).not.toHaveBeenCalled();
  });

  it("for a valid token it still hashes the password and calls resetPasswordWithToken", async () => {
    const { auth } = await import("@/lib/auth");
    const hash = vi.spyOn((await auth.$context).password, "hash");
    const res = await callReset();
    expect(res.status).toBe(200);
    expect(hash).toHaveBeenCalledWith(NEW);
    expect(data.resetPasswordWithToken).toHaveBeenCalledWith(sha(TOKEN), `hashed:${NEW}`);
  });

  it("500 and one log line without the token, password or address when the data layer throws", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    data.resetPasswordWithToken.mockRejectedValue(
      Object.assign(new Error(`failed for ${TOKEN} ${NEW} jamie@example.test`), { cause: { code: "08006" } }),
    );
    const res = await callReset();
    expect(res.status).toBe(500);
    expect(await res.json()).toMatchObject({ ok: false, error: expect.any(String) });
    expect(logged).toHaveBeenCalled();
    const out = JSON.stringify(logged.mock.calls);
    for (const secret of [TOKEN, sha(TOKEN), NEW, "jamie@example.test"]) expect(out).not.toContain(secret);
  });
});

describe("POST /api/password/check", () => {
  it("is valid for a live token, looked up by its SHA-256", async () => {
    const res = await callCheck();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, valid: true });
    expect(data.isResetTokenValid).toHaveBeenCalledWith(sha(TOKEN));
  });

  it("is not valid for an unknown, used or expired token", async () => {
    data.isResetTokenValid.mockResolvedValue(false);
    const res = await callCheck();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, valid: false });
  });

  it.each([
    ["a malformed token", { token: "short" }],
    ["no token", {}],
  ])("is not valid for %s, without a lookup", async (_l, b) => {
    const res = await callCheck(b);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, valid: false });
    expect(data.isResetTokenValid).not.toHaveBeenCalled();
  });

  it("never consumes the token", async () => {
    await callCheck();
    expect(data.resetPasswordWithToken).not.toHaveBeenCalled();
  });
});
