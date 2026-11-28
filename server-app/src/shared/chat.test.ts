import { describe, expect, it } from "vitest";
import { CHAT_MESSAGE_MAX, CHAT_PAGE_SIZE, CHAT_POLL_MS, INBOX_POLL_MS, chatMessageInputSchema, directStartSchema } from "./chat";

const TRIP = "3f2b8c1e-5d4a-4e6f-9a7b-0c1d2e3f4a5b";

describe("chat constants", () => {
  it("match the plan", () => {
    expect(CHAT_MESSAGE_MAX).toBe(2000);
    expect(CHAT_POLL_MS).toBe(5000);
    expect(INBOX_POLL_MS).toBe(15000);
    expect(CHAT_PAGE_SIZE).toBe(100);
  });
});

describe("chatMessageInputSchema", () => {
  it("trims the body", () => {
    expect(chatMessageInputSchema.parse({ body: "  hi there \n" })).toEqual({ body: "hi there" });
  });
  it("rejects an empty body", () => {
    expect(chatMessageInputSchema.safeParse({ body: "" }).success).toBe(false);
  });
  it("rejects a whitespace-only body", () => {
    expect(chatMessageInputSchema.safeParse({ body: " \t\n " }).success).toBe(false);
  });
  it("accepts 2000 characters and rejects 2001", () => {
    expect(chatMessageInputSchema.safeParse({ body: "a".repeat(2000) }).success).toBe(true);
    expect(chatMessageInputSchema.safeParse({ body: "a".repeat(2001) }).success).toBe(false);
  });
  it("rejects a missing or non-string body", () => {
    expect(chatMessageInputSchema.safeParse({}).success).toBe(false);
    expect(chatMessageInputSchema.safeParse({ body: 5 }).success).toBe(false);
  });
});

describe("directStartSchema", () => {
  it("accepts a trip id and body, joinerId optional", () => {
    expect(directStartSchema.safeParse({ tripId: TRIP, body: "hello" }).success).toBe(true);
    expect(directStartSchema.safeParse({ tripId: TRIP, joinerId: "u-2", body: "hello" }).success).toBe(true);
  });
  it("rejects a non-uuid trip id, an empty joinerId and a blank body", () => {
    expect(directStartSchema.safeParse({ tripId: "nope", body: "hello" }).success).toBe(false);
    expect(directStartSchema.safeParse({ tripId: TRIP, joinerId: "", body: "hello" }).success).toBe(false);
    expect(directStartSchema.safeParse({ tripId: TRIP, body: "   " }).success).toBe(false);
  });
});
