import type { Metadata } from "next";
import type { OrganizerTripsPage } from "server-app/shared";
import { UrlPagination } from "@/components/list-pagination";
import { CreateTripButton } from "@/components/trips/create-trip-dialog";
import { OrganizerTripCard } from "@/components/trips/organizer-trip-card";
import { apiGet } from "@/lib/api";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "My Trips" };

export default async function MyTripsPage({ searchParams }: PageProps<"/organizer/trips">) {
  await requireUser();
  const sp = await searchParams;
  // Paging is parsed and clamped by server-app; the page only forwards it.
  const query = new URLSearchParams();
  if (typeof sp.page === "string") query.set("page", sp.page);
  if (typeof sp.size === "string") query.set("size", sp.size);
  const { trips, ...meta } = await apiGet<OrganizerTripsPage>(`/api/organizer/trips?${query}`);

  return (
    <div className="space-y-6 pt-2">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-bold tracking-tight">My Trips</h1>
        <CreateTripButton />
      </header>
      {meta.total === 0 ? (
        <p className="text-muted-foreground">No trips yet. Create your first one!</p>
      ) : (
        <div className="space-y-4">
          <div id="trips-list" className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {trips.map((t) => (
              <OrganizerTripCard key={t.id} trip={t} />
            ))}
          </div>
          <UrlPagination meta={meta} listId="trips-list" />
        </div>
      )}
    </div>
  );
}
