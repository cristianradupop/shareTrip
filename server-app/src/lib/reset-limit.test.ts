import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { rateLimit } from "@/db/schema";

// Own fake db: each upsert records its key and resolves to a count that grows per key (a fixed window row).
const fake = vi.hoisted(() => ({
  counts: new Map<string, number>(),
  keys: [] as string[],
  tables: [] as unknown[],
  lastRequest: 0,
}));

vi.mock("server-only", () => ({}));
vi.mock("@/db/client", () => ({
  db: {
    insert: (table: unknown) => {
      fake.tables.push(table);
      return {
        values: (v: { key: string }) => {
          fake.keys.push(v.key);
          return {
            onConflictDoUpdate: () => ({
              returning: async () => {
                const count = (fake.counts.get(v.key) ?? 0) + 1;
                fake.counts.set(v.key, count);
                return [{ count, lastRequest: fake.lastRequest }];
              },
            }),
          };
        },
      };
    },
  },
}));

const {
  RESET_EMAIL_LIMIT_MAX,
  RESET_IP_LIMIT_MAX,
  RESET_LIMIT_WINDOW_SECONDS,
  consumeResetAttempt,
  resetEmailKey,
  resetIpKey,
} = await import("./reset-limit");

const NOW = 1_800_000_000_000;
const req = (ip = "203.0.113.7") => new Request("http://app.test/api/password/forgot", { method: "POST", headers: { "x-forwarded-for": ip } });
const sha = (s: string) => createHash("sha256").update(s).digest("hex");

beforeEach(() => {
  fake.counts.clear();
  fake.keys.length = 0;
  fake.tables.length = 0;
  fake.lastRequest = NOW;
});

describe("reset limiter constants and keys", () => {
  it("allows 10 per IP and 3 per email per 3600 seconds", () => {
    expect(RESET_IP_LIMIT_MAX).toBe(10);
    expect(RESET_EMAIL_LIMIT_MAX).toBe(3);
    expect(RESET_LIMIT_WINDOW_SECONDS).toBe(3600);
  });

  it("keys the IP as <ip>|/password/forgot, unknown without an IP", () => {
    expect(resetIpKey("203.0.113.7")).toBe("203.0.113.7|/password/forgot");
    expect(resetIpKey(null)).toBe("unknown|/password/forgot");
  });

  it("keys the email by the hash of the lowercased address, never the raw address", () => {
    const key = resetEmailKey("Alex@Example.test");
    expect(key).toBe(`reset-email|${sha("alex@example.test")}`);
    expect(key).not.toContain("alex");
    expect(key).not.toContain("example");
    expect(resetEmailKey("ALEX@example.TEST")).toBe(key);
  });
});

describe("consumeResetAttempt", () => {
  it("writes to rate_limit under the IP key and the hashed email key, never the raw email", async () => {
    expect(await consumeResetAttempt(req(), "Alex@Example.test", NOW)).toBe(true);
    expect(fake.tables.every((t) => t === rateLimit)).toBe(true);
    expect(fake.keys).toContain("203.0.113.7|/password/forgot");
    expect(fake.keys).toContain(resetEmailKey("alex@example.test"));
    expect(fake.keys.join(" ")).not.toContain("example.test");
  });

  it("allows 3 attempts for one email and denies the 4th, whatever the case", async () => {
    const results: boolean[] = [];
    for (const e of ["a@x.test", "A@X.test", "a@x.TEST", "a@x.test"]) results.push(await consumeResetAttempt(req(), e, NOW));
    expect(results).toEqual([true, true, true, false]);
  });

  it("counts different emails separately", async () => {
    for (let i = 0; i < 3; i++) await consumeResetAttempt(req(), "a@x.test", NOW);
    expect(await consumeResetAttempt(req(), "b@x.test", NOW)).toBe(true);
  });

  it("allows 10 attempts from one IP and denies the 11th, even with fresh emails", async () => {
    const results: boolean[] = [];
    for (let i = 0; i < 11; i++) results.push(await consumeResetAttempt(req("198.51.100.9"), `user${i}@x.test`, NOW));
    expect(results.slice(0, 10).every(Boolean)).toBe(true);
    expect(results[10]).toBe(false);
  });

  it("does not mix IPs", async () => {
    for (let i = 0; i < 10; i++) await consumeResetAttempt(req("198.51.100.9"), `user${i}@x.test`, NOW);
    expect(await consumeResetAttempt(req("198.51.100.10"), "other@x.test", NOW)).toBe(true);
  });
});
