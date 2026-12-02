import "server-only";
import { count, desc, eq, lt, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { contactMessages } from "@/db/schema";
import { pageMeta, type Paging } from "@/shared/pagination";
import type { AdminContactMessage, AdminContactMessagesResponse } from "@/shared/types";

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

/** One page of contact messages for the admin inbox, newest first. */
export async function getContactMessagesPage(paging: Paging): Promise<AdminContactMessagesResponse> {
  const readPage = (page: number) =>
    db
      .select()
      .from(contactMessages)
      .orderBy(desc(contactMessages.createdAt), desc(contactMessages.id))
      .limit(paging.size)
      .offset((page - 1) * paging.size);

  const [[{ total }], firstRows] = await Promise.all([db.select({ total: count() }).from(contactMessages), readPage(paging.page)]);
  const meta = pageMeta(paging.page, paging.size, total);
  const rows = meta.page === paging.page ? firstRows : await readPage(meta.page);
  const messages: AdminContactMessage[] = rows.map((r) => ({
    id: r.id,
    name: r.name,
    email: r.email,
    topic: r.topic,
    message: r.message,
    createdAt: r.createdAt.toISOString(),
  }));
  return { messages, ...meta };
}

/** Deletes one contact message. False when there is no such message. */
export async function deleteContactMessage(id: string): Promise<boolean> {
  const rows = await db.delete(contactMessages).where(eq(contactMessages.id, id)).returning({ id: contactMessages.id });
  return rows.length > 0;
}
