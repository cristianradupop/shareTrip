import "server-only";
import { and, eq, gt, like, lt, ne } from "drizzle-orm";
import { db } from "@/db/client";
import { account, session, user, verification } from "@/db/schema";
import { accountSubject, buildEvent, recordEvent } from "@/lib/audit";
import { resetIdentifier } from "@/lib/reset-token";

const RESET_PREFIX = "password-reset:%";

export async function findUserByEmail(email: string) {
  const [row] = await db
    .select({ id: user.id, name: user.name, email: user.email })
    .from(user)
    .where(eq(user.email, email))
    .limit(1);
  return row ?? null;
}

export async function storeResetToken(userId: string, hash: string, expiresAt: Date): Promise<void> {
  await db.insert(verification).values({
    id: crypto.randomUUID(),
    identifier: resetIdentifier(hash),
    value: userId,
    expiresAt,
  });
}

/** Read-only on purpose: a link scanner opening the page must not consume the token. */
export async function isResetTokenValid(hash: string): Promise<boolean> {
  const rows = await db
    .select({ id: verification.id })
    .from(verification)
    .where(and(eq(verification.identifier, resetIdentifier(hash)), gt(verification.expiresAt, new Date())))
    .limit(1);
  return rows.length > 0;
}

export async function pruneExpiredResetTokens(now: Date): Promise<void> {
  await db.delete(verification).where(and(like(verification.identifier, RESET_PREFIX), lt(verification.expiresAt, now)));
}

class NoCredentialAccount extends Error {}

/**
 * Consumes the token, sets the new password and signs the account out everywhere, in one transaction.
 * Null when no live token matches or the user has no credential account (then everything rolls back,
 * the token included).
 */
export async function resetPasswordWithToken(hash: string, passwordHash: string) {
  try {
    return await resetInTransaction(hash, passwordHash);
  } catch (error) {
    if (error instanceof NoCredentialAccount) return null;
    throw error;
  }
}

async function resetInTransaction(hash: string, passwordHash: string) {
  return db.transaction(async (tx) => {
    const [token] = await tx
      .delete(verification)
      .where(and(eq(verification.identifier, resetIdentifier(hash)), gt(verification.expiresAt, new Date())))
      .returning({ value: verification.value });
    if (!token) return null;

    const [found] = await tx
      .select({ id: user.id, name: user.name, email: user.email })
      .from(user)
      .where(eq(user.id, token.value))
      .limit(1);
    if (!found) return null;

    const updated = await tx
      .update(account)
      .set({ password: passwordHash })
      .where(and(eq(account.userId, found.id), eq(account.providerId, "credential")))
      .returning({ id: account.id });
    if (updated.length === 0) throw new NoCredentialAccount();
    await tx.delete(session).where(eq(session.userId, found.id));
    await tx
      .delete(verification)
      .where(and(eq(verification.value, found.id), like(verification.identifier, RESET_PREFIX), ne(verification.identifier, resetIdentifier(hash))));
    await recordEvent(
      tx,
      buildEvent("account.password_reset", { id: found.id, name: found.name, role: "holder" }, accountSubject(found)),
    );
    return found;
  });
}
