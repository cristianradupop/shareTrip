import { sql } from "drizzle-orm";
import { db } from "@/db/client";
import { rateLimit } from "@/db/schema";
import { hashIp } from "@/lib/analytics";
import { clientIp } from "@/lib/client-ip";

export const CONTACT_LIMIT_MAX = 5;
export const CONTACT_LIMIT_WINDOW_SECONDS = 3600;

const WINDOW_MS = CONTACT_LIMIT_WINDOW_SECONDS * 1000;

export type ContactVerdict = { allowed: true } | { allowed: false; retryAfterSeconds: number };

/**
 * Counts one contact message for the caller's IP in an hourly window, in one atomic upsert on `rate_limit`.
 * The key holds an IP hash salted per UTC day, so no raw IP is stored; `pruneAnalytics` removes idle rows.
 * The daily salt rotation restarts the window at UTC midnight (accepted).
 */
export async function consumeContactAttempt(req: Request, { salt, now = Date.now() }: { salt: string; now?: number }): Promise<ContactVerdict> {
  const [row] = await db
    .insert(rateLimit)
    .values({ id: crypto.randomUUID(), key: `contact:${hashIp(clientIp(req) ?? "unknown", salt)}`, count: 1, lastRequest: now })
    .onConflictDoUpdate({
      target: rateLimit.key,
      set: {
        count: sql`CASE WHEN ${rateLimit.lastRequest} <= ${now}::bigint - ${WINDOW_MS}::bigint THEN 1 ELSE ${rateLimit.count} + 1 END`,
        lastRequest: sql`CASE WHEN ${rateLimit.lastRequest} <= ${now}::bigint - ${WINDOW_MS}::bigint THEN ${now}::bigint ELSE ${rateLimit.lastRequest} END`,
      },
    })
    .returning({ count: rateLimit.count, lastRequest: rateLimit.lastRequest });
  if (row.count > CONTACT_LIMIT_MAX) {
    return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((row.lastRequest + WINDOW_MS - now) / 1000)) };
  }
  return { allowed: true };
}
