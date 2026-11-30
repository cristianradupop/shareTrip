import "server-only";
import { eq, sql, type SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { db } from "@/db/client";
import { identityVerifications } from "@/db/schema";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
export type VerificationRow = typeof identityVerifications.$inferInsert;

// Correlated "this user has a verification that has not expired". The date is a string
// parameter (the column is a date), computed in JS so it matches the OCR check.
export function verifiedExpr(userIdColumn: AnyPgColumn): SQL<boolean> {
  const today = new Date().toISOString().slice(0, 10);
  return sql<boolean>`exists (select 1 from ${identityVerifications} where ${identityVerifications.userId} = ${userIdColumn} and ${identityVerifications.expiresOn} >= ${today})`;
}

export async function findByHash(docHash: string): Promise<{ userId: string } | null> {
  const [row] = await db
    .select({ userId: identityVerifications.userId })
    .from(identityVerifications)
    .where(eq(identityVerifications.docHash, docHash))
    .limit(1);
  return row ?? null;
}

export async function upsertVerification(tx: Tx, row: VerificationRow): Promise<void> {
  await tx
    .insert(identityVerifications)
    .values(row)
    .onConflictDoUpdate({ target: identityVerifications.userId, set: { ...row, userId: undefined, verifiedAt: new Date() } });
}

export async function deleteVerification(tx: Tx, userId: string): Promise<void> {
  await tx.delete(identityVerifications).where(eq(identityVerifications.userId, userId));
}
