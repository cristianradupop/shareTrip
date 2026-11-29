import { eq, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { rateLimit } from "@/db/schema";

export const PASSWORD_LIMIT_MAX = 5;
export const PASSWORD_LIMIT_WINDOW_SECONDS = 900;

const WINDOW_MS = PASSWORD_LIMIT_WINDOW_SECONDS * 1000;

export type PasswordVerdict = { allowed: true } | { allowed: false; retryAfterSeconds: number };

type Deleter = { delete: (table: typeof rateLimit) => { where: (cond: ReturnType<typeof eq>) => PromiseLike<unknown> } };

export function passwordLimitKey(userId: string): string {
  return `password|${userId}`;
}

/** Counts one password-change attempt for the user in a 15-minute window, in one atomic upsert on `rate_limit`. */
export async function consumePasswordAttempt(userId: string, now = Date.now()): Promise<PasswordVerdict> {
  const [row] = await db
    .insert(rateLimit)
    .values({ id: crypto.randomUUID(), key: passwordLimitKey(userId), count: 1, lastRequest: now })
    .onConflictDoUpdate({
      target: rateLimit.key,
      set: {
        count: sql`CASE WHEN ${rateLimit.lastRequest} <= ${now}::bigint - ${WINDOW_MS}::bigint THEN 1 ELSE ${rateLimit.count} + 1 END`,
        lastRequest: sql`CASE WHEN ${rateLimit.lastRequest} <= ${now}::bigint - ${WINDOW_MS}::bigint THEN ${now}::bigint ELSE ${rateLimit.lastRequest} END`,
      },
    })
    .returning({ count: rateLimit.count, lastRequest: rateLimit.lastRequest });
  if (row.count > PASSWORD_LIMIT_MAX) {
    return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((row.lastRequest + WINDOW_MS - now) / 1000)) };
  }
  return { allowed: true };
}

/** Forgets the user's failed attempts after a successful change; runs in the caller's transaction. */
export async function clearPasswordAttempts(tx: Deleter, userId: string): Promise<void> {
  await tx.delete(rateLimit).where(eq(rateLimit.key, passwordLimitKey(userId)));
}
