import { beforeEach, describe, expect, it, vi } from "vitest";

const captured = vi.hoisted(() => ({ queries: [] as string[] }));

vi.mock("server-only", () => ({}));
// Real drizzle query builder, no connection (same approach as ratings.sql.test.ts).
vi.mock("@/db/client", async () => {
  const { drizzle } = await import("drizzle-orm/postgres-js");
  const db = drizzle.mock({ logger: { logQuery: (q: string) => void captured.queries.push(q) } });
  return { db };
});

import { deleteContactMessage, getContactMessagesPage } from "./contact";

const normalized = () => captured.queries.map((q) => q.replace(/\s+/g, " "));

describe("contact inbox SQL", () => {
  beforeEach(() => {
    captured.queries.length = 0;
  });

  it("orders newest first with the id as tie-break and pages with limit/offset", async () => {
    await getContactMessagesPage({ page: 2, size: 10 }).catch(() => undefined);
    const rows = normalized().find((q) => q.includes("order by"));
    expect(rows).toContain(`order by "contact_messages"."created_at" desc, "contact_messages"."id" desc`);
    expect(rows).toMatch(/limit \$/);
    expect(rows).toMatch(/offset \$/);
  });

  it("deletes by id", async () => {
    await deleteContactMessage("3f2b8c1e-5d4a-4e6f-9a7b-0c1d2e3f4a5b").catch(() => undefined);
    const del = normalized().find((q) => /^delete from/i.test(q));
    expect(del).toContain('"contact_messages"');
    expect(del).toContain('"id" = $1');
  });
});
