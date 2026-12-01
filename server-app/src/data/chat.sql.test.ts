import { beforeEach, describe, expect, it, vi } from "vitest";

const captured = vi.hoisted(() => ({ queries: [] as string[] }));

vi.mock("server-only", () => ({}));
// Real drizzle query builder, no connection: logQuery runs before the driver call, which then fails and is swallowed.
vi.mock("@/db/client", async () => {
  const { drizzle } = await import("drizzle-orm/postgres-js");
  const db = drizzle.mock({ logger: { logQuery: (q: string) => void captured.queries.push(q) } });
  return { db };
});

import { countUnread } from "./chat";

async function statements(): Promise<string[]> {
  captured.queries.length = 0;
  await countUnread("u1").catch(() => undefined);
  return captured.queries.map((q) => q.replace(/\s+/g, " ").toLowerCase());
}

// Found by content, not order: the two statements run in parallel.
async function unreadSql(): Promise<string> {
  const qs = await statements();
  const q = qs.find((s) => s.includes("lateral"));
  expect(q, `no unread statement among: ${qs.join(" || ")}`).toBeDefined();
  return q!;
}

describe("countUnread SQL", () => {
  beforeEach(() => {
    captured.queries.length = 0;
  });

  it("issues exactly two statements: the unread count and the hasSent lookup", async () => {
    expect(await statements()).toHaveLength(2);
  });

  it("builds the visible conversations with union, never union all", async () => {
    const q = await unreadSql();
    expect(q).toMatch(/\bunion\b(?! all)/);
    expect(q).not.toContain("union all");
  });

  it("covers the organizer, joiner and group-member branches", async () => {
    const q = await unreadSql();
    expect(q).toContain(`"trips"."organizer_id" = $`);
    expect(q).toContain(`"conversations"."joiner_id" = $`);
    expect(q).toContain(`"trip_members"."user_id" = $`);
    expect(q).toContain(`"conversations"."joiner_id" is null`);
  });

  it("counts per conversation with a lateral probe, excluding own messages", async () => {
    const q = await unreadSql();
    expect(q).toContain("lateral");
    expect(q).toContain(`"messages"."sender_id" <> $`);
  });

  it("treats a missing read marker as -infinity so created_at stays an index condition", async () => {
    const q = await unreadSql();
    expect(q).toContain(`coalesce("conversation_reads"."last_read_at", '-infinity'`);
  });

  it("has no group by", async () => {
    expect(await unreadSql()).not.toContain("group by");
  });

  it("looks up hasSent with sender_id = $ and a limit", async () => {
    const qs = await statements();
    const sent = qs.find((s) => !s.includes("lateral"));
    expect(sent).toBeDefined();
    expect(sent).toContain(`"messages"."sender_id" = $`);
    expect(sent).toMatch(/limit \$\d+/);
  });
});
