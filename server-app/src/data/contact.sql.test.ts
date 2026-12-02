import { beforeEach, describe, expect, it, vi } from "vitest";

const captured = vi.hoisted(() => ({ queries: [] as { sql: string; params: unknown[] }[] }));

vi.mock("server-only", () => ({}));
// Real drizzle query builder, no connection: logQuery runs before the driver call, which then fails and is swallowed.
vi.mock("@/db/client", async () => {
  const { drizzle } = await import("drizzle-orm/postgres-js");
  const db = drizzle.mock({ logger: { logQuery: (q: string, params: unknown[]) => void captured.queries.push({ sql: q, params }) } });
  return { db };
});

import { db } from "@/db/client";
import { saveContactMessage } from "./contact";

describe("saveContactMessage SQL", () => {
  beforeEach(() => {
    captured.queries.length = 0;
    // The insert runs first and must succeed for the prune to run; only the delete is captured here.
    vi.spyOn(db, "insert").mockReturnValue({ values: async () => undefined } as unknown as ReturnType<typeof db.insert>);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
  });

  it("prunes messages older than 12 months without a JS Date parameter", async () => {
    await saveContactMessage({ name: "A", email: "a@b.co", topic: "general", message: "Hello there friend" }).catch(() => undefined);
    const del = captured.queries.find((q) => /^delete from/i.test(q.sql));
    expect(del, "no delete statement captured").toBeDefined();
    const text = del!.sql.replace(/\s+/g, " ").toLowerCase();
    expect(text).toContain('"contact_messages"');
    expect(text).toMatch(/"created_at" < now\(\) - make_interval\(months => \$1::integer\)/);
    expect(del!.params).toEqual([12]);
    expect(del!.params.some((p) => p instanceof Date)).toBe(false);
  });
});
