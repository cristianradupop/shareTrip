import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RESET_TOKEN_TTL_MS, hashResetToken, newResetToken, resetIdentifier, resetLink } from "./reset-token";
import { resetTokenSchema } from "./validators";

afterEach(() => vi.unstubAllEnvs());

describe("newResetToken", () => {
  it("is 43 base64url chars and passes the token schema", () => {
    const t = newResetToken();
    expect(t).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(resetTokenSchema.safeParse(t).success).toBe(true);
  });

  it("is different every time", () => {
    expect(newResetToken()).not.toBe(newResetToken());
  });
});

describe("hashResetToken", () => {
  it("is the deterministic SHA-256 hex (64 chars) of the token", () => {
    const t = "A".repeat(43);
    expect(hashResetToken(t)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashResetToken(t)).toBe(createHash("sha256").update(t).digest("hex"));
    expect(hashResetToken(t)).toBe(hashResetToken(t));
    expect(hashResetToken(t)).not.toBe(hashResetToken("B".repeat(43)));
  });
});

describe("resetIdentifier and TTL", () => {
  it("prefixes the hash with password-reset:", () => {
    expect(resetIdentifier("abc123")).toBe("password-reset:abc123");
  });

  it("lives one hour", () => {
    expect(RESET_TOKEN_TTL_MS).toBe(3_600_000);
  });
});

describe("resetLink", () => {
  it("uses the origin of BETTER_AUTH_URL, dropping its path", () => {
    vi.stubEnv("BETTER_AUTH_URL", "https://app.example/some/path?x=1");
    const t = "A".repeat(43);
    expect(resetLink(t)).toBe(`https://app.example/reset-password?token=${t}`);
  });
});
