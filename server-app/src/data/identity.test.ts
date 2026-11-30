import { PgDialect } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/db/client", async () => (await import("../test/helpers")).dbModule());

const { user } = await import("@/db/schema");
const { identityVerifications } = await import("@/db/schema");
const { verifiedExpr } = await import("./identity");

const today = () => new Date().toISOString().slice(0, 10);
const render = (q: unknown) => {
  const r = new PgDialect().sqlToQuery(sql`${q as never}`);
  return { text: r.sql.replace(/\s+/g, " "), params: r.params };
};

describe("identity_verifications table", () => {
  it("has the columns of the plan", () => {
    expect(Object.keys(identityVerifications).sort()).toEqual(
      expect.arrayContaining(["userId", "docType", "mrzFormat", "issuingCountry", "expiresOn", "mrzSurname", "mrzGivenNames", "docHash", "imagePath", "verifiedAt"]),
    );
  });
});

describe("verifiedExpr", () => {
  it("is a correlated exists on the user id, with expiry >= today as a string parameter", () => {
    const { text, params } = render(verifiedExpr(user.id));
    expect(text.toLowerCase()).toContain("exists");
    expect(text).toContain("identity_verifications");
    expect(text).toContain(`"user"."id"`);
    expect(text).toMatch(/expires_on" >= \$/);
    expect(params).toContain(today());
    expect(params.some((p) => p instanceof Date)).toBe(false);
  });
});
