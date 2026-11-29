import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "@/db/client";
import { rateLimit } from "@/db/schema";
import { clientIp } from "@/lib/client-ip";

export const RESET_IP_LIMIT_MAX = 10;
export const RESET_EMAIL_LIMIT_MAX = 3;
export const RESET_LIMIT_WINDOW_SECONDS = 3600;

const WINDOW_MS = RESET_LIMIT_WINDOW_SECONDS * 1000;

export function resetIpKey(ip: string | null): string {
  return `${ip ?? "unknown"}|/password/forgot`;
}

/** Keyed by the hash of the lowercased address, so no raw email lands in `rate_limit`. */
export function resetEmailKey(email: string): string {
  return `reset-email|${createHash("sha256").update(email.toLowerCase()).digest("hex")}`;
}

/** One atomic fixed-window upsert; returns the count inside the current window. */
async function hit(key: string, now: number): Promise<number> {
  const [row] = await db
    .insert(rateLimit)
    .values({ id: crypto.randomUUID(), key, count: 1, lastRequest: now })
    .onConflictDoUpdate({
      target: rateLimit.key,
      set: {
        count: sql`CASE WHEN ${rateLimit.lastRequest} <= ${now}::bigint - ${WINDOW_MS}::bigint THEN 1 ELSE ${rateLimit.count} + 1 END`,
        lastRequest: sql`CASE WHEN ${rateLimit.lastRequest} <= ${now}::bigint - ${WINDOW_MS}::bigint THEN ${now}::bigint ELSE ${rateLimit.lastRequest} END`,
      },
    })
    .returning({ count: rateLimit.count, lastRequest: rateLimit.lastRequest });
  return row.count;
}

/** Counts the attempt for the caller's IP, then for the email; false once either limit is passed. */
export async function consumeResetAttempt(req: Request, email: string, now = Date.now()): Promise<boolean> {
  if ((await hit(resetIpKey(clientIp(req)), now)) > RESET_IP_LIMIT_MAX) return false;
  return (await hit(resetEmailKey(email), now)) <= RESET_EMAIL_LIMIT_MAX;
}
