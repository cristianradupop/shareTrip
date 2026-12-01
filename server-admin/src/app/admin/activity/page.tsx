import type { Metadata } from "next";
import type { AdminEventsResponse } from "server-app/shared";
import { SortArrows } from "@/components/admin/sort-arrows";
import { EventTable } from "@/components/admin/event-table";
import { UrlPagination } from "@/components/list-pagination";
import { apiGet } from "@/lib/api";
import { requireAdmin } from "@/lib/session";

export const metadata: Metadata = { title: "Activity" };

export default async function AdminActivityPage({ searchParams }: PageProps<"/admin/activity">) {
  await requireAdmin(); // checked again here: layouts do not protect direct data access
  const sp = await searchParams;
  // Paging is parsed and clamped by server-app; the page only forwards it.
  const query = new URLSearchParams({ view: "activity" });
  if (typeof sp.page === "string") query.set("page", sp.page);
  if (typeof sp.size === "string") query.set("size", sp.size);
  if (typeof sp.sort === "string") query.set("sort", sp.sort);
  const { events, ...meta } = await apiGet<AdminEventsResponse>(`/api/admin/events?${query}`);
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Activity</h1>
        <p className="mt-1 text-muted-foreground">
          Trip events: creating, editing, requesting, leaving, approving and declining. History cannot be edited or
          deleted.
        </p>
      </div>
      <div className="space-y-4">
        <div className="flex items-center">
          <SortArrows />
        </div>
        <div id="events-list">
          <EventTable events={events} subjectHeading="Trip" />
        </div>
        {meta.total > 0 && <UrlPagination meta={meta} summary listId="events-list" />}
      </div>
    </div>
  );
}
