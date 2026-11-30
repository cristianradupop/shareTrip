import "server-only";
import { asc, count, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { auditEvents, trips, user } from "@/db/schema";
import type { ActorRole, AuditAction, AuditEventRow, AuditView } from "@/shared/audit";
import { pageMeta, type Paging } from "@/shared/pagination";
import type { SortDir } from "@/shared/sort";
import type { AdminEventsResponse } from "@/shared/types";
import { textKeyOrder } from "./sort-order";

const FILTERS = {
  account: eq(auditEvents.category, "account"),
  activity: eq(auditEvents.category, "trip"),
  audit: eq(auditEvents.actorRole, "admin"),
};

export async function listEvents(view: AuditView, paging: Paging & { sort?: SortDir }): Promise<AdminEventsResponse> {
  const d = paging.sort;
  const order = d
    ? [textKeyOrder(auditEvents.subjectLabel, d), asc(auditEvents.subjectId), desc(auditEvents.createdAt), desc(auditEvents.id)]
    : [desc(auditEvents.createdAt), desc(auditEvents.id)];

  const readPage = (page: number) =>
    db
      .select({
        e: auditEvents,
        // The subject may have been deleted since the event was written.
        exists: sql<boolean>`case ${auditEvents.subjectType}
          when 'user' then exists (select 1 from ${user} where ${user.id} = ${auditEvents.subjectId})
          else exists (select 1 from ${trips} where ${trips.id}::text = ${auditEvents.subjectId})
        end`,
      })
      .from(auditEvents)
      .where(FILTERS[view])
      .orderBy(...order)
      .limit(paging.size)
      .offset((page - 1) * paging.size);

  const [[{ total }], firstRows] = await Promise.all([
    db.select({ total: count() }).from(auditEvents).where(FILTERS[view]),
    readPage(paging.page),
  ]);
  const meta = pageMeta(paging.page, paging.size, total);
  const rows = meta.page === paging.page ? firstRows : await readPage(meta.page);

  const events: AuditEventRow[] = rows.map(({ e, exists }) => ({
    id: e.id,
    createdAt: e.createdAt.toISOString(),
    category: e.category === "account" ? "account" : "trip",
    action: e.action as AuditAction,
    actor: { id: e.actorId, name: e.actorName, role: e.actorRole as ActorRole },
    subject: {
      type: e.subjectType === "user" ? "user" : "trip",
      id: e.subjectId,
      label: e.subjectLabel,
      email: e.subjectEmail,
      exists: Boolean(exists),
    },
    related: e.relatedId ? { id: e.relatedId, label: e.relatedLabel ?? "" } : null,
    changedFields: e.changedFields,
    reason: e.reason,
    newRole: e.newRole,
    autoDeclined: e.autoDeclined,
  }));
  return { events, ...meta };
}
