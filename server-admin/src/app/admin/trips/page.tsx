import type { Metadata } from "next";
import type { AdminTripsResponse } from "server-app/shared";
import { TripsTable } from "@/components/admin/trips-table";
import { apiGet } from "@/lib/api";
import { requireAdmin } from "@/lib/session";

export const metadata: Metadata = { title: "Trips" };

const STATUSES = ["active", "full", "cancelled"];

export default async function AdminTripsPage({ searchParams }: PageProps<"/admin/trips">) {
  await requireAdmin(); // checked again here: layouts do not protect direct data access
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const status = typeof sp.status === "string" && STATUSES.includes(sp.status) ? sp.status : "";

  // Paging is parsed and clamped by server-app; the page only forwards it.
  const query = new URLSearchParams();
  if (q) query.set("q", q);
  if (status) query.set("status", status);
  if (typeof sp.page === "string") query.set("page", sp.page);
  if (typeof sp.size === "string") query.set("size", sp.size);
  if (typeof sp.sort === "string") query.set("sort", sp.sort);
  const { trips, ...meta } = await apiGet<AdminTripsResponse>(`/api/admin/trips?${query}`);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Trips</h1>
        <p className="mt-1 text-muted-foreground">Every trip on the platform. Read only.</p>
      </div>
      <TripsTable trips={trips} meta={meta} q={q} status={status} />
    </div>
  );
}
