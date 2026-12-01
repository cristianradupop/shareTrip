import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { hashDocumentNumber } = await import("./id-hash");

// Assumed: hashDocumentNumber(docType, country, number) -> HMAC-SHA256 hex keyed by env IDENTITY_HASH_SECRET.
beforeEach(() => vi.stubEnv("IDENTITY_HASH_SECRET", "secret-one"));

describe("hashDocumentNumber", () => {
  it("is a stable 64-char hex string", async () => {
    const a = await hashDocumentNumber("passport", "ROU", "AB1234567");
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(await hashDocumentNumber("passport", "ROU", "AB1234567")).toBe(a);
  });

  it("never contains the plain number", async () => {
    expect(await hashDocumentNumber("passport", "ROU", "AB1234567")).not.toContain("1234567");
  });

  it("differs with another secret", async () => {
    const a = await hashDocumentNumber("passport", "ROU", "AB1234567");
    vi.stubEnv("IDENTITY_HASH_SECRET", "secret-two");
    expect(await hashDocumentNumber("passport", "ROU", "AB1234567")).not.toBe(a);
  });

  it("differs by document type, country and number", async () => {
    const a = await hashDocumentNumber("passport", "ROU", "AB1234567");
    expect(await hashDocumentNumber("id_card", "ROU", "AB1234567")).not.toBe(a);
    expect(await hashDocumentNumber("passport", "GBR", "AB1234567")).not.toBe(a);
    expect(await hashDocumentNumber("passport", "ROU", "AB1234568")).not.toBe(a);
  });

  it("throws when the secret is not set", async () => {
    vi.stubEnv("IDENTITY_HASH_SECRET", "");
    await expect(Promise.resolve().then(() => hashDocumentNumber("passport", "ROU", "AB1234567"))).rejects.toThrow();
  });
});
