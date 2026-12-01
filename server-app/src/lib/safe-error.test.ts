import { describe, expect, it } from "vitest";
import { errorSummary } from "./safe-error";

describe("errorSummary", () => {
  it("keeps only the error name and the cause code", () => {
    const error = new Error("Failed query: insert ... params: +40721000111", { cause: { code: "23505", detail: "secret" } });
    expect(errorSummary(error)).toEqual({ error: "Error", code: "23505" });
  });

  it("has no code when there is no string cause code", () => {
    expect(errorSummary(new TypeError("boom")).error).toBe("TypeError");
    expect(errorSummary(new Error("x", { cause: { code: 5 } })).code).toBeUndefined();
    expect(errorSummary(new Error("x")).code).toBeUndefined();
  });

  it("returns the error's own nodemailer-style code", () => {
    expect(errorSummary(Object.assign(new Error("auth failed for user@x.test"), { code: "EAUTH" }))).toEqual({
      error: "Error",
      code: "EAUTH",
    });
  });

  it("ignores an own code that is not an E-code, and keeps the cause code behaviour", () => {
    expect(errorSummary(Object.assign(new Error("x"), { code: "secret-123" })).code).toBeUndefined();
    expect(errorSummary(Object.assign(new Error("x"), { code: "eauth" })).code).toBeUndefined();
    expect(errorSummary(new Error("x", { cause: { code: "23505" } })).code).toBe("23505");
  });

  it("maps a non-Error to unknown", () => {
    expect(errorSummary("params: +40721000111")).toEqual({ error: "unknown" });
    expect(errorSummary(null)).toEqual({ error: "unknown" });
  });
});
