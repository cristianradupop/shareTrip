import { describe, expect, it } from "vitest";
import { normalizePhone, planPhoneFixes } from "./phone";
import { PHONE_PATTERN } from "./validators";

describe("normalizePhone", () => {
  it.each([
    ["+40 721-000.111", "+40721000111"],
    ["(0721) 000 111", "+40721000111"],
    ["0040721000111", "+40721000111"],
    ["  0721 000 111 ", "+40721000111"],
    ["+40721000111", "+40721000111"],
    ["+12025550101", "+12025550101"],
  ])("%j -> %s", (raw, expected) => {
    expect(normalizePhone(raw)).toBe(expected);
  });

  it.each(["abc", "40721000111", "000123", "", "+1234567"])("%j -> null", (raw) => {
    expect(normalizePhone(raw)).toBeNull();
  });

  it("only ever returns values that match the phone rule", () => {
    for (const raw of ["+40 721 000 111", "0721000111", "0044 20 7946 0958"]) {
      const out = normalizePhone(raw);
      expect(out === null || PHONE_PATTERN.test(out)).toBe(true);
    }
  });
});

describe("planPhoneFixes", () => {
  const rows = [
    { id: "ok", phone: "+40721000111" },
    { id: "fix1", phone: "0721 000 111" },
    { id: "fix2", phone: "+40 (721) 000-222" },
    { id: "bad", phone: "abc" },
  ];

  it("lists changes and unfixable ids, leaving valid rows out of both", () => {
    expect(planPhoneFixes(rows)).toEqual({
      changes: [
        { id: "fix1", from: "0721 000 111", to: "+40721000111" },
        { id: "fix2", from: "+40 (721) 000-222", to: "+40721000222" },
      ],
      unfixable: ["bad"],
    });
  });

  it("is idempotent: applying the changes and planning again gives no changes", () => {
    const plan = planPhoneFixes(rows);
    const applied = rows.map((r) => ({ id: r.id, phone: plan.changes.find((c) => c.id === r.id)?.to ?? r.phone }));
    expect(planPhoneFixes(applied).changes).toEqual([]);
  });

  it("returns empty lists for no rows", () => {
    expect(planPhoneFixes([])).toEqual({ changes: [], unfixable: [] });
  });
});
