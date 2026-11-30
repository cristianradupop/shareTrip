import { sql } from "drizzle-orm";
import { db } from "@/db/client";
import { rateLimit } from "@/db/schema";

export const VERIFICATION_LIMIT_MAX = 10;
export const VERIFICATION_LIMIT_WINDOW_SECONDS = 3600;
export const VERIFICATION_LIMIT_MESSAGE = "Too many document uploads. Try again later.";

const WINDOW_MS = VERIFICATION_LIMIT_WINDOW_SECONDS * 1000;

export type VerificationVerdict = { allowed: true } | { allowed: false; retryAfterSeconds: number };

/**
 * Counts one document upload for the user in a single atomic upsert on the shared `rate_limit` table
 * (fixed window, `last_request` is the window start, same scheme as the sign-up limit).
 */
export async function consumeVerificationAttempt(userId: string, now = Date.now()): Promise<VerificationVerdict> {
  const [row] = await db
    .insert(rateLimit)
    .values({ id: crypto.randomUUID(), key: `${userId}|/verification`, count: 1, lastRequest: now })
    .onConflictDoUpdate({
      target: rateLimit.key,
      set: {
        count: sql`CASE WHEN ${rateLimit.lastRequest} <= ${now}::bigint - ${WINDOW_MS}::bigint THEN 1 ELSE ${rateLimit.count} + 1 END`,
        lastRequest: sql`CASE WHEN ${rateLimit.lastRequest} <= ${now}::bigint - ${WINDOW_MS}::bigint THEN ${now}::bigint ELSE ${rateLimit.lastRequest} END`,
      },
    })
    .returning({ count: rateLimit.count, lastRequest: rateLimit.lastRequest });
  if (!(row.count > VERIFICATION_LIMIT_MAX)) return { allowed: true };
  return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((row.lastRequest + WINDOW_MS - now) / 1000)) };
}
