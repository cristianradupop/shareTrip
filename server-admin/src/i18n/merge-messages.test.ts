import { describe, expect, it } from "vitest";
import { mergeMessages } from "./merge-messages";

describe("mergeMessages", () => {
  it("a key missing in the override comes from the base (English fallback)", () => {
    expect(mergeMessages({ a: "Hello", b: "World" }, { a: "Salut" })).toEqual({ a: "Salut", b: "World" });
  });

  it("override strings win", () => {
    expect(mergeMessages({ a: "Hello" }, { a: "Hallo" })).toEqual({ a: "Hallo" });
  });

  it("merges nested objects, filling only the missing leaves", () => {
    const base = { join: { join: "Join", full: "Full" }, nav: { home: "Home" } };
    const override = { join: { join: "Alătură-te" } };
    expect(mergeMessages(base, override)).toEqual({
      join: { join: "Alătură-te", full: "Full" },
      nav: { home: "Home" },
    });
  });

  it("does not mutate its inputs", () => {
    const base = { a: { b: "x", c: "y" } };
    const override = { a: { b: "z" } };
    mergeMessages(base, override);
    expect(base).toEqual({ a: { b: "x", c: "y" } });
    expect(override).toEqual({ a: { b: "z" } });
  });
});
