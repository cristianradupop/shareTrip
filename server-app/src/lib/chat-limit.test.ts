import { beforeEach, describe, expect, it, vi } from "vitest";
import { rateLimit } from "@/db/schema";

// Own fake db: captures insert(table).values(v).onConflictDoUpdate(c).returning(r) and resolves to `returned`.
const fake = vi.hoisted(() => ({
  returned: [] as Array<{ count: number; lastRequest: number }>,
  table: undefined as unknown,
  values: undefined as Record<string, unknown> | undefined,
  conflict: undefined as { target: unknown; set: Record<string, unknown> } | undefined,
}));

vi.mock("server-only", () => ({}));
vi.mock("@/db/client", () => ({
  db: {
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
  },
}));

const { CHAT_LIMIT_MAX, CHAT_LIMIT_WINDOW_SECONDS, consumeChatAttempt } = await import("./chat-limit");

const NOW = 1_800_000_000_000;

beforeEach(() => {
  fake.returned = [{ count: 1, lastRequest: NOW }];
  fake.values = undefined;
  fake.conflict = undefined;
  fake.table = undefined;
});

describe("chat limiter", () => {
  it("allows 20 per 60 seconds", () => {
    expect(CHAT_LIMIT_MAX).toBe(20);
    expect(CHAT_LIMIT_WINDOW_SECONDS).toBe(60);
  });

  it("upserts into rate_limit under chat|<userId>", async () => {
    await consumeChatAttempt("u-1", NOW);
    expect(fake.table).toBe(rateLimit);
    expect(fake.values).toMatchObject({ key: "chat|u-1", count: 1, lastRequest: NOW });
    expect(fake.conflict?.target).toBe(rateLimit.key);
  });

  it("gives two users two keys", async () => {
    await consumeChatAttempt("u-1", NOW);
    const first = fake.values?.key;
    await consumeChatAttempt("u-2", NOW);
    expect(first).not.toBe(fake.values?.key);
    expect(fake.values?.key).toBe("chat|u-2");
  });

  it("allows up to the max", async () => {
    fake.returned = [{ count: 20, lastRequest: NOW }];
    expect(await consumeChatAttempt("u-1", NOW)).toEqual({ allowed: true });
  });

  it("refuses over the max with the seconds left", async () => {
    fake.returned = [{ count: 21, lastRequest: NOW - 60_000 + 30_000 }];
    expect(await consumeChatAttempt("u-1", NOW)).toEqual({ allowed: false, retryAfterSeconds: 30 });
  });

  it("never reports less than 1 second", async () => {
    fake.returned = [{ count: 25, lastRequest: NOW - 60_000 }];
    expect(await consumeChatAttempt("u-1", NOW)).toEqual({ allowed: false, retryAfterSeconds: 1 });
  });
});
