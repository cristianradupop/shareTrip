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

const { CONTACT_LIMIT_MAX, CONTACT_LIMIT_WINDOW_SECONDS, consumeContactAttempt } = await import("./contact-limit");

const HOUR = 3_600_000;
const NOW = 1_800_000_000_000;
const IP = "203.0.113.9";
const req = (xff: string = IP) => new Request("http://app.test/api/contact", { method: "POST", headers: { "x-forwarded-for": xff } });

beforeEach(() => {
  fake.returned = [{ count: 1, lastRequest: NOW }];
  fake.values = undefined;
  fake.conflict = undefined;
  fake.table = undefined;
});

describe("constants", () => {
  it("match the spec", () => {
    expect(CONTACT_LIMIT_MAX).toBe(5);
    expect(CONTACT_LIMIT_WINDOW_SECONDS).toBe(3600);
  });
});

describe("consumeContactAttempt", () => {
  it("upserts into rate_limit under a contact: key that holds no raw IP", async () => {
    await consumeContactAttempt(req(), { salt: "daily-salt", now: NOW });
    expect(fake.table).toBe(rateLimit);
    expect(String(fake.values?.key)).toMatch(/^contact:[0-9a-f]{64}$/);
    expect(fake.values).toMatchObject({ count: 1, lastRequest: NOW });
    expect(typeof fake.values?.id).toBe("string");
    expect(JSON.stringify(fake.values)).not.toContain(IP);
    expect(fake.conflict?.target).toBe(rateLimit.key);
    expect(Object.keys(fake.conflict?.set ?? {}).sort()).toEqual(["count", "lastRequest"]);
  });

  it("gives two IPs and two salts different keys", async () => {
    await consumeContactAttempt(req("203.0.113.9"), { salt: "s", now: NOW });
    const first = fake.values?.key;
    await consumeContactAttempt(req("203.0.113.10"), { salt: "s", now: NOW });
    const second = fake.values?.key;
    await consumeContactAttempt(req("203.0.113.9"), { salt: "t", now: NOW });
    expect(new Set([first, second, fake.values?.key]).size).toBe(3);
  });

  it("allows the 5th message", async () => {
    fake.returned = [{ count: 5, lastRequest: NOW }];
    expect(await consumeContactAttempt(req(), { salt: "s", now: NOW })).toEqual({ allowed: true });
  });

  it("refuses the 6th with the seconds left, rounded up", async () => {
    fake.returned = [{ count: 6, lastRequest: NOW - HOUR + 90_001 }];
    expect(await consumeContactAttempt(req(), { salt: "s", now: NOW })).toEqual({ allowed: false, retryAfterSeconds: 91 });
  });

  it("never returns a Retry-After below 1 second", async () => {
    fake.returned = [{ count: 9, lastRequest: NOW - HOUR - 5000 }];
    expect(await consumeContactAttempt(req(), { salt: "s", now: NOW })).toEqual({ allowed: false, retryAfterSeconds: 1 });
  });
});
