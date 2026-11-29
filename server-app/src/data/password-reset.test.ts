import { beforeEach, describe, expect, it, vi } from "vitest";

// Own db fake: queued results per kind of query (select / update / delete, in call order), writes recorded per table.
// The reset deletes with RETURNING, so an empty delete queue means "no live token".
const q = vi.hoisted(() => ({
  select: [] as unknown[][],
  update: [] as unknown[][],
  delete: [] as unknown[][],
  inserts: [] as { table: unknown; values: unknown }[],
  updates: [] as { table: unknown; set: unknown }[],
  deletes: [] as unknown[],
}));

vi.mock("server-only", () => ({}));
vi.mock("@/db/client", () => {
  const chain = (next: () => unknown[], on?: { values?: (v: unknown) => void; set?: (v: unknown) => void }): unknown => {
    const p: unknown = new Proxy(function () {}, {
      get(_t, prop) {
        if (prop === "then") return (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => Promise.resolve(next()).then(res, rej);
        if (prop === "values") return (v: unknown) => (on?.values?.(v), p);
        if (prop === "set") return (v: unknown) => (on?.set?.(v), p);
        return () => p;
      },
      apply: () => p,
    });
    return p;
  };
  const tx = {
    select: () => chain(() => q.select.shift() ?? []),
    update: (table: unknown) => chain(() => q.update.shift() ?? [], { set: (set) => q.updates.push({ table, set }) }),
    delete: (table: unknown) => {
      q.deletes.push(table);
      return chain(() => q.delete.shift() ?? []);
    },
    insert: (table: unknown) => chain(() => [], { values: (values) => q.inserts.push({ table, values }) }),
  };
  return { db: { ...tx, transaction: async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx) } };
});

const { account, auditEvents, session, verification } = await import("@/db/schema");
const { findUserByEmail, isResetTokenValid, pruneExpiredResetTokens, resetPasswordWithToken, storeResetToken } =
  await import("./password-reset");

const HASH = "a".repeat(64);
const NEW_HASH = "scrypt$new-password-hash";
const USER = { id: "u-1", name: "Jamie Traveler", email: "jamie@example.test" };
const events = () => q.inserts.filter((i) => i.table === auditEvents).map((i) => i.values as Record<string, unknown>);

beforeEach(() => {
  q.select.length = 0;
  q.update.length = 0;
  q.delete.length = 0;
  q.inserts.length = 0;
  q.updates.length = 0;
  q.deletes.length = 0;
});

describe("resetPasswordWithToken", () => {
  beforeEach(() => {
    q.delete.push([{ value: USER.id, userId: USER.id }]); // the live token, consumed by DELETE ... RETURNING
    q.select.push([USER]); // user lookup
    q.update.push([{ id: "acc-1" }]); // the credential account row updated
  });

  it("returns the user", async () => {
    expect(await resetPasswordWithToken(HASH, NEW_HASH)).toEqual(USER);
  });

  it("consumes the token, sets the credential password, signs out every session and drops the other reset tokens", async () => {
    await resetPasswordWithToken(HASH, NEW_HASH);
    expect(q.deletes.filter((t) => t === verification).length).toBeGreaterThanOrEqual(2);
    expect(q.deletes).toContain(session);
    const pw = q.updates.find((u) => u.table === account);
    expect(pw?.set).toMatchObject({ password: NEW_HASH });
  });

  it("records one account.password_reset event by the holder, without any password text", async () => {
    await resetPasswordWithToken(HASH, NEW_HASH);
    expect(events()).toHaveLength(1);
    expect(events()[0]).toMatchObject({
      category: "account",
      action: "account.password_reset",
      actorId: USER.id,
      actorRole: "holder",
      subjectId: USER.id,
      changedFields: [],
    });
    const payload = JSON.stringify(events());
    expect(payload).not.toContain(NEW_HASH);
    expect(payload).not.toContain(HASH);
  });

  it("returns null and writes nothing when no live token matches", async () => {
    q.delete.length = 0;
    q.select.length = 0;
    expect(await resetPasswordWithToken(HASH, NEW_HASH)).toBeNull();
    expect(q.updates).toHaveLength(0);
    expect(q.deletes).not.toContain(session);
    expect(events()).toHaveLength(0);
  });

  it("returns null and records no audit event when the credential account update matches no row", async () => {
    q.update.length = 0;
    expect(await resetPasswordWithToken(HASH, NEW_HASH)).toBeNull();
    expect(events()).toHaveLength(0);
  });
});

describe("storeResetToken", () => {
  it("inserts the hashed identifier with the user id and the expiry", async () => {
    const expiresAt = new Date(Date.now() + 3_600_000);
    await storeResetToken("u-1", HASH, expiresAt);
    const row = q.inserts.find((i) => i.table === verification)?.values as Record<string, unknown> | undefined;
    expect(row).toMatchObject({ identifier: `password-reset:${HASH}`, value: "u-1", expiresAt });
  });
});

describe("findUserByEmail", () => {
  it("returns the id, name and email of a match", async () => {
    q.select.push([USER]);
    expect(await findUserByEmail("jamie@example.test")).toEqual(USER);
  });

  it("returns nothing for an unknown address", async () => {
    expect(await findUserByEmail("nobody@example.test")).toBeFalsy();
  });
});

describe("isResetTokenValid", () => {
  it("is true when a live row exists", async () => {
    q.select.push([{ id: "v-1" }]);
    expect(await isResetTokenValid(HASH)).toBe(true);
  });

  it("is false when none exists (unknown, used or expired)", async () => {
    expect(await isResetTokenValid(HASH)).toBe(false);
  });

  it("never deletes anything (a link scanner must not consume the token)", async () => {
    q.select.push([{ id: "v-1" }]);
    await isResetTokenValid(HASH);
    expect(q.deletes).toHaveLength(0);
  });
});

describe("pruneExpiredResetTokens", () => {
  it("deletes from verification", async () => {
    await pruneExpiredResetTokens(new Date());
    expect(q.deletes).toEqual([verification]);
  });
});
