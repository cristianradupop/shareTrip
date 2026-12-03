import { beforeEach, describe, expect, it, vi } from "vitest";

const inserts: { table: unknown; values: Record<string, unknown> }[] = [];

vi.mock("@/db/client", () => {
  const tx = {
    insert: (table: unknown) => ({
      values: async (values: Record<string, unknown>) => {
        inserts.push({ table, values });
      },
    }),
  };
  return { db: { transaction: async (fn: (t: typeof tx) => Promise<void>) => fn(tx) } };
});

vi.mock("@/lib/auth", () => ({
  auth: { $context: Promise.resolve({ password: { hash: async (p: string) => `hashed:${p}` } }) },
}));

const { createCredentialUser } = await import("./user-service");
const { account, auditEvents, user } = await import("@/db/schema");

const input = {
  email: "Alex@Demo.Test",
  username: "Alex.Popescu",
  password: "Demo-Pass-123!",
  firstName: "Alex",
  lastName: "Popescu",
  phone: "+40721000111",
  address: "Cluj",
  birthDate: "1995-04-12",
  role: "user" as const,
  gender: "female" as const,
};

describe("createCredentialUser", () => {
  beforeEach(() => {
    inserts.length = 0;
  });

  it("inserts a user and a linked credential account in one transaction", async () => {
    const id = await createCredentialUser(input);

    expect(inserts).toHaveLength(2);
    expect(inserts[0].table).toBe(user);
    expect(inserts[1].table).toBe(account);
    expect(inserts[0].values.id).toBe(id);
    expect(inserts[1].values).toMatchObject({ userId: id, accountId: id, providerId: "credential" });
  });

  it("normalizes email and username to lowercase but keeps the display username", async () => {
    await createCredentialUser(input);
    expect(inserts[0].values).toMatchObject({
      email: "alex@demo.test",
      username: "alex.popescu",
      displayUsername: "Alex.Popescu",
      name: "Alex Popescu",
    });
  });

  it("inserts the gender with the user row", async () => {
    await createCredentialUser(input);
    expect(inserts[0].values).toMatchObject({ gender: "female" });
    await createCredentialUser({ ...input, gender: "male" });
    expect(inserts[2].values).toMatchObject({ gender: "male" });
  });

  it("stores only the hash, never the plain password", async () => {
    await createCredentialUser(input);
    expect(inserts[1].values.password).toBe("hashed:Demo-Pass-123!");
    expect(JSON.stringify(inserts[0].values)).not.toContain("Demo-Pass-123!");
  });

  it("writes no audit event without an actor (seed scripts)", async () => {
    await createCredentialUser(input);
    expect(inserts.some((i) => i.table === auditEvents)).toBe(false);
  });

  it("writes an account.created event by the admin in the same transaction when an actor is given", async () => {
    const id = await createCredentialUser(input, { actor: { id: "admin-1", name: "Ada Admin" } });
    const ev = inserts.filter((i) => i.table === auditEvents).map((i) => i.values);
    expect(ev).toHaveLength(1);
    expect(ev[0]).toMatchObject({
      action: "account.created",
      actorId: "admin-1",
      actorRole: "admin",
      actorName: "Ada Admin",
      subjectType: "user",
      subjectId: id,
      subjectLabel: "Alex Popescu",
      subjectEmail: "alex@demo.test",
    });
    expect(JSON.stringify(ev[0])).not.toContain("Demo-Pass-123!");
    expect(JSON.stringify(ev[0])).not.toContain("hashed:");
  });

  it("rejects an under-18 birth date and writes nothing", async () => {
    const n = new Date();
    const young = new Date(Date.UTC(n.getUTCFullYear() - 17, 0, 1)).toISOString().slice(0, 10);
    await expect(createCredentialUser({ ...input, birthDate: young })).rejects.toThrow("You must be at least 18 years old");
    expect(inserts).toHaveLength(0);
  });

  it("rejects over 120 years", async () => {
    await expect(createCredentialUser({ ...input, birthDate: "1850-01-01" })).rejects.toThrow("Birth date is not valid");
    expect(inserts).toHaveLength(0);
  });
});
