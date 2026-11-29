import { beforeEach, describe, expect, it, vi } from "vitest";
import { rateLimit } from "@/db/schema";

// Own fake db: upsert chain resolves to `returned`; delete(table).where(cond) is recorded.
const fake = vi.hoisted(() => ({
  returned: [] as Array<{ count: number; lastRequest: number }>,
  table: undefined as unknown,
  values: undefined as Record<string, unknown> | undefined,
  conflict: undefined as { target: unknown; set: Record<string, unknown> } | undefined,
  deletedFrom: [] as unknown[],
  wheres: [] as unknown[],
}));

const writer = {
  insert: (table: unknown) => {
    fake.table = table;
    return {
      values: (v: Record<string, unknown>) => {
        fake.values = v;
        return {
          onConflictDoUpdate: (c: { target: unknown; set: Record<string, unknown> }) => {
            fake.conflict = c;
            return { returning: async () => fake.returned };
          },
        };
      },
    };
  },
  delete: (table: unknown) => {
    fake.deletedFrom.push(table);
    return {
      where: async (cond: unknown) => {
        fake.wheres.push(cond);
      },
    };
  },
};

vi.mock("server-only", () => ({}));
vi.mock("@/db/client", () => ({ db: writer }));

const { PASSWORD_LIMIT_MAX, PASSWORD_LIMIT_WINDOW_SECONDS, clearPasswordAttempts, consumePasswordAttempt, passwordLimitKey } =
  await import("./password-limit");

const NOW = 1_800_000_000_000;
const WINDOW_MS = 900_000;

beforeEach(() => {
  fake.returned = [{ count: 1, lastRequest: NOW }];
  fake.values = undefined;
  fake.conflict = undefined;
  fake.table = undefined;
  fake.deletedFrom.length = 0;
  fake.wheres.length = 0;
});

describe("password limiter", () => {
  it("allows 5 per 900 seconds, keyed password|<userId>", () => {
    expect(PASSWORD_LIMIT_MAX).toBe(5);
    expect(PASSWORD_LIMIT_WINDOW_SECONDS).toBe(900);
    expect(passwordLimitKey("u-1")).toBe("password|u-1");
  });

  it("upserts into rate_limit under password|<userId>", async () => {
    await consumePasswordAttempt("u-1", NOW);
    expect(fake.table).toBe(rateLimit);
    expect(fake.values).toMatchObject({ key: "password|u-1", count: 1, lastRequest: NOW });
    expect(fake.conflict?.target).toBe(rateLimit.key);
  });

  it("allows the 5th attempt", async () => {
    fake.returned = [{ count: 5, lastRequest: NOW }];
    expect(await consumePasswordAttempt("u-1", NOW)).toEqual({ allowed: true });
  });

  it("refuses the 6th attempt with the seconds left", async () => {
    fake.returned = [{ count: 6, lastRequest: NOW - WINDOW_MS + 120_000 }];
    expect(await consumePasswordAttempt("u-1", NOW)).toEqual({ allowed: false, retryAfterSeconds: 120 });
  });

  it("never reports less than 1 second", async () => {
    fake.returned = [{ count: 9, lastRequest: NOW - WINDOW_MS }];
    expect(await consumePasswordAttempt("u-1", NOW)).toEqual({ allowed: false, retryAfterSeconds: 1 });
  });

  it("clearPasswordAttempts deletes from rate_limit", async () => {
    await clearPasswordAttempts(writer as never, "u-1");
    expect(fake.deletedFrom).toEqual([rateLimit]);
    expect(fake.wheres).toHaveLength(1);
  });
});
