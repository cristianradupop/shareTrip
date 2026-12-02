import { getTableConfig } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import { contactMessages } from "./contact";

const cfg = () => getTableConfig(contactMessages);

describe("contact_messages table", () => {
  it("is named contact_messages with the planned columns", () => {
    expect(cfg().name).toBe("contact_messages");
    expect(cfg().columns.map((c) => c.name).sort()).toEqual(["created_at", "email", "id", "message", "name", "topic"]);
  });

  it("requires every column and has no foreign keys", () => {
    expect(cfg().columns.every((c) => c.notNull)).toBe(true);
    expect(cfg().foreignKeys).toHaveLength(0);
  });

  it("indexes created_at", () => {
    const idx = cfg().indexes.find((i) => i.config.name === "contact_messages_created_idx");
    expect((idx!.config.columns as { name: string }[]).map((c) => c.name)).toEqual(["created_at"]);
  });
});
