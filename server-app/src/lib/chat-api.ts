import "server-only";
import { z } from "zod";
import { loadConversationAccess } from "@/data/chat";
import { jsonError } from "@/lib/api-auth";
import { canReadConversation, type ConversationAccess } from "@/lib/chat-rules";

export const NO_STORE = { "Cache-Control": "private, no-store" };

export const tooManyRequests = (retryAfterSeconds: number) =>
  Response.json(
    { ok: false, error: "You are sending messages too fast, try again shortly" },
    { status: 429, headers: { "Retry-After": String(retryAfterSeconds) } },
  );

/** The conversation's access context, or a 404 Response: a bad id, a missing chat and a non-participant look the same. */
export async function requireConversation(
  id: string,
  userId: string,
): Promise<{ ok: true; access: ConversationAccess } | { ok: false; response: Response }> {
  const notFound = { ok: false as const, response: jsonError("Conversation not found", 404) };
  if (!z.uuid().safeParse(id).success) return notFound;
  const access = await loadConversationAccess(id, userId);
  if (!access || !canReadConversation(access, userId)) return notFound;
  return { ok: true, access };
}
