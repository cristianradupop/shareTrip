import { describe, expect, it } from "vitest";
import { pickSeedHalf } from "./identity-seed";

// Assumed: pickSeedHalf(users: { id; role; createdAt: Date }[]) -> { id; docType: "passport" | "id_card" }[].
// Non-admins are ordered by (createdAt, id); the even indexes are picked; the doc type alternates passport, id_card.
const u = (id: string, t: number, role = "user") => ({ id, role, createdAt: new Date(t) });

describe("pickSeedHalf", () => {
  const users = [u("e", 5), u("a", 1), u("adm", 2, "admin"), u("c", 3), u("b", 2), u("d", 4)];

  it("picks the even indexes of the non-admins ordered by creation", () => {
    expect(pickSeedHalf(users).map((x) => x.id)).toEqual(["a", "c", "e"]);
  });

  it("is deterministic whatever the input order", () => {
    expect(pickSeedHalf([...users].reverse())).toEqual(pickSeedHalf(users));
  });

  it("breaks creation ties by id", () => {
    expect(pickSeedHalf([u("z", 1), u("y", 1), u("x", 1)]).map((x) => x.id)).toEqual(["x", "z"]);
  });

  it("never picks an admin", () => {
    expect(pickSeedHalf([u("adm", 1, "admin"), u("adm2", 2, "admin")])).toEqual([]);
  });

  it("alternates passport and id_card", () => {
    expect(pickSeedHalf(users).map((x) => x.docType)).toEqual(["passport", "id_card", "passport"]);
  });

  it("returns nothing for no users", () => {
    expect(pickSeedHalf([])).toEqual([]);
  });
});
