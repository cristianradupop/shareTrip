import type { Metadata } from "next";
import { CreateTripButton } from "@/components/trips/create-trip-dialog";
import { OrganizerTripCard } from "@/components/trips/organizer-trip-card";
import type { OrganizerTripsResponse } from "server-app/shared";
import Link from "next/link";
import { ListPager } from "@/components/list-pager";
import { apiGet } from "@/lib/api";
import { pageHref, parsePageParam } from "@/lib/paging";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "My Trips" };

export default async function MyTripsPage({ searchParams }: PageProps<"/organizer/trips">) {
  await requireUser();
  const sp = await searchParams;
  const page = parsePageParam(sp.page);
  const data = page === null ? null : await apiGet<OrganizerTripsResponse>(`/api/organizer/trips?page=${page}`);
  const trips = data?.trips ?? [];
  const outOfRange = page === null || (page > 1 && trips.length === 0);

  return (
    <div className="space-y-6 pt-2">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-bold tracking-tight">My Trips</h1>
        <CreateTripButton />
      </header>
      {outOfRange ? (
        <div className="space-y-3">
          <p className="text-muted-foreground">Nothing on this page.</p>
          <Link href={pageHref("/organizer/trips", { page: 1 })} className="text-sm font-medium text-primary hover:underline">
            Go to first page
          </Link>
        </div>
      ) : trips.length === 0 ? (
        <p className="text-muted-foreground">No trips yet. Create your first one!</p>
      ) : (
        <>
          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {trips.map((t) => (
              <OrganizerTripCard key={t.id} trip={t} />
            ))}
          </div>
          {data && <ListPager basePath="/organizer/trips" page={data.page} pageCount={data.pageCount} />}
        </>
      )}
    </div>
  );
}
