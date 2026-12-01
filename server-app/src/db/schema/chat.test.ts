import { getTableConfig } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import { messages } from "./chat";

const find = (name: string) => getTableConfig(messages).indexes.find((i) => i.config.name === name);
const columnNames = (name: string) =>
  (find(name)!.config.columns as unknown as { name: string }[]).map((c) => c.name);

describe("messages indexes", () => {
  it("defines messages_sender_idx on sender_id (backs the hasSent lookup)", () => {
    expect(find("messages_sender_idx")).toBeDefined();
    expect(columnNames("messages_sender_idx")).toEqual(["sender_id"]);
  });

  it("keeps messages_conversation_created_idx on (conversation_id, created_at)", () => {
    expect(find("messages_conversation_created_idx")).toBeDefined();
    expect(columnNames("messages_conversation_created_idx")).toEqual(["conversation_id", "created_at"]);
  });
});
