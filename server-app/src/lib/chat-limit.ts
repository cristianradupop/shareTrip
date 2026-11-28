import { sql } from "drizzle-orm";
import { db } from "@/db/client";
import { rateLimit } from "@/db/schema";

export const CHAT_LIMIT_MAX = 20;
export const CHAT_LIMIT_WINDOW_SECONDS = 60;

const WINDOW_MS = CHAT_LIMIT_WINDOW_SECONDS * 1000;

export type ChatVerdict = { allowed: true } | { allowed: false; retryAfterSeconds: number };

/** Counts one message attempt for the user in a per-minute window, in one atomic upsert on `rate_limit`. */
export async function consumeChatAttempt(userId: string, now = Date.now()): Promise<ChatVerdict> {
  const [row] = await db
    .insert(rateLimit)
    .values({ id: crypto.randomUUID(), key: `chat|${userId}`, count: 1, lastRequest: now })
    .onConflictDoUpdate({
      target: rateLimit.key,
      set: {
        count: sql`CASE WHEN ${rateLimit.lastRequest} <= ${now}::bigint - ${WINDOW_MS}::bigint THEN 1 ELSE ${rateLimit.count} + 1 END`,
        lastRequest: sql`CASE WHEN ${rateLimit.lastRequest} <= ${now}::bigint - ${WINDOW_MS}::bigint THEN ${now}::bigint ELSE ${rateLimit.lastRequest} END`,
      },
    })
    .returning({ count: rateLimit.count, lastRequest: rateLimit.lastRequest });
  if (row.count > CHAT_LIMIT_MAX) {
    return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((row.lastRequest + WINDOW_MS - now) / 1000)) };
  }
  return { allowed: true };
}
