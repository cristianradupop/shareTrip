import "server-only";
import { lt, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { contactMessages } from "@/db/schema";

export const CONTACT_RETENTION_MONTHS = 12;

type ContactRow = { name: string; email: string; topic: string; message: string };

/** Stores a contact message, then best-effort deletes messages older than 12 months. */
export async function saveContactMessage(input: ContactRow) {
  await db.insert(contactMessages).values({ name: input.name, email: input.email, topic: input.topic, message: input.message });
  await db
    .delete(contactMessages)
    .where(lt(contactMessages.createdAt, sql`now() - make_interval(months => ${CONTACT_RETENTION_MONTHS}::integer)`))
    .catch((error: unknown) => {
      // Name and code only: a DrizzleQueryError message carries the query params.
      const code = (error as { cause?: { code?: string } } | null)?.cause?.code;
      console.error("contact prune failed", error instanceof Error ? error.name : "unknown", code);
    });
}
