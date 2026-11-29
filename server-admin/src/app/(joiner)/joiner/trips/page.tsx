import { Compass } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { JoinerTripCard } from "@/components/joiner/joiner-trip-card";
import { ListPager } from "@/components/list-pager";
import { apiGet } from "@/lib/api";
import { pageHref, parsePageParam } from "@/lib/paging";
import { parseWhen, type JoinerTrip, type JoinerTripsPage, type JoinerTripsWhen } from "server-app/shared";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "My Trips" };

// Example trips for demonstration purposes
const EXAMPLE_TRIPS: JoinerTrip[] = [
  {
    id: "example-1",
    destinationCity: "Brasov",
    destinationCountry: "Romania",
    departureDate: "2026-12-15",
    returnDate: "2026-12-18",
    organizerName: "Ana R.",
    status: "active",
    photoUrl: "https://images.unsplash.com/photo-1567521464027-f127ff144326?w=800&h=400&fit=crop",
  },
  {
    id: "example-2",
    destinationCity: "Paris",
    destinationCountry: "France",
    departureDate: "2027-01-20",
    returnDate: "2027-01-24",
    organizerName: "Mihai P.",
    status: "active",
    photoUrl: "https://images.unsplash.com/photo-1502602898657-3e91760cbb34?w=800&h=400&fit=crop",
  },
  {
    id: "example-3",
    destinationCity: "Barcelona",
    destinationCountry: "Spain",
    departureDate: "2027-02-10",
    returnDate: "2027-02-15",
    organizerName: "Laura M.",
    status: "active",
    photoUrl: "https://images.unsplash.com/photo-1562883676-8c5bffe20c4d?w=800&h=400&fit=crop",
  },
];

const TABS: { when: JoinerTripsWhen; label: string }[] = [
  { when: "upcoming", label: "Upcoming" },
  { when: "past", label: "Past" },
];

export default async function MyJoinedTripsPage({ searchParams }: PageProps<"/joiner/trips">) {
  await requireUser();
  const sp = await searchParams;
  const when = parseWhen(typeof sp.when === "string" ? sp.when : undefined);
  const page = parsePageParam(sp.page);
  const data = page === null ? null : await apiGet<JoinerTripsPage>(`/api/joiner/trips?when=${when}&page=${page}`);
  const trips = data?.trips ?? [];
  const outOfRange = page === null || (trips.length === 0 && page > 1);
  const noTripsAtAll = data !== null && data.counts.upcoming + data.counts.past === 0;
  const otherWhen: JoinerTripsWhen = when === "upcoming" ? "past" : "upcoming";
  const otherCount = data?.counts[otherWhen] ?? 0;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div><p className="text-sm font-medium text-primary">Your travel plans</p><h1 className="mt-1 text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">My Trips</h1><p className="mt-2 text-sm text-muted-foreground">Trips where the organizer has approved your request.</p></div>
        <Link href="/#trips" className="rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90">Find a trip</Link>
      </header>
      <nav aria-label="Trip period" className="flex gap-2">
        {TABS.map((tab) => (
          <Link
            key={tab.when}
            href={pageHref("/joiner/trips", { page: 1, when: tab.when })}
            aria-current={tab.when === when ? "page" : undefined}
            className={`rounded-full px-4 py-2 text-sm font-medium ${tab.when === when ? "bg-primary text-primary-foreground" : "bg-muted text-foreground hover:bg-muted/70"}`}
          >
            {tab.label}
          </Link>
        ))}
      </nav>
      {outOfRange ? (
        <div className="space-y-3">
          <p className="text-muted-foreground">Nothing on this page.</p>
          <Link href={pageHref("/joiner/trips", { page: 1, when })} className="text-sm font-medium text-primary hover:underline">
            Go to first page
          </Link>
        </div>
      ) : trips.length ? (
        <>
          <div className="grid gap-4 xl:grid-cols-2">{trips.map((trip) => <JoinerTripCard key={trip.id} trip={trip} />)}</div>
          {data && <ListPager basePath="/joiner/trips" page={data.page} pageCount={data.pageCount} when={when} />}
        </>
      ) : !noTripsAtAll ? (
        <div className="space-y-3">
          <p className="text-muted-foreground">{when === "upcoming" ? "No upcoming trips." : "No past trips."}</p>
          {otherCount > 0 && (
            <Link href={pageHref("/joiner/trips", { page: 1, when: otherWhen })} className="text-sm font-medium text-primary hover:underline">
              {when === "upcoming" ? "See your past trips" : "See your upcoming trips"}
            </Link>
          )}
        </div>
      ) : (
        <>
          <div className="grid gap-4 xl:grid-cols-2">{EXAMPLE_TRIPS.map((trip) => <JoinerTripCard key={trip.id} trip={trip} />)}</div>
          <div className="rounded-[1.75rem] border border-border bg-muted/40 px-6 py-12 text-center sm:px-10">
            <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-primary/10 text-primary"><Compass className="size-7" /></span>
            <h2 className="mt-4 text-xl font-semibold text-foreground">Ready to join a trip?</h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">Explore available trips and request to join. Once an organizer approves your request, the trip will appear in your joined trips.</p>
            <Link href="/#trips" className="mt-5 inline-flex rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90">Explore community trips</Link>
          </div>
        </>
      )}
    </div>
  );
}
