import { Compass } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { JoinerTripCard } from "@/components/joiner/joiner-trip-card";
import { UrlPagination } from "@/components/list-pagination";
import { apiGet } from "@/lib/api";
import type { JoinerTrip, JoinerTripsPage } from "server-app/shared";
import { requireUser } from "@/lib/session";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("joiner.meta"))("trips") };
}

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

export default async function JoinerTripsPage({ searchParams }: PageProps<"/joiner/trips">) {
  await requireUser();
  const t = await getTranslations("joiner.trips");
  const sp = await searchParams;
  // Paging is parsed and clamped by server-app; the page only forwards it.
  const past = sp.when === "past";
  const query = new URLSearchParams({ list: "trips" });
  if (past) query.set("when", "past");
  if (typeof sp.page === "string") query.set("page", sp.page);
  if (typeof sp.size === "string") query.set("size", sp.size);
  const { trips, ...meta } = await apiGet<JoinerTripsPage>(`/api/joiner/trips?${query}`);

  // Show example trips if no real trips exist (never in past mode: they are not finished trips)
  const displayTrips = trips.length > 0 || past ? trips : EXAMPLE_TRIPS;
  const filterClass = (active: boolean) =>
    `rounded-full px-4 py-1.5 text-sm font-medium transition-colors ${active ? "bg-primary text-primary-foreground" : "border border-border bg-background hover:bg-muted"}`;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div><p className="text-sm font-medium text-primary">{t("eyebrow")}</p><h1 className="mt-1 text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">{t("title")}</h1><p className="mt-2 text-sm text-muted-foreground">{t("lead")}</p></div>
        <Link href="/#trips" data-track="joiner-find-trip" className="rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90">{t("find")}</Link>
      </header>
      <nav aria-label={t("filterLabel")} className="flex gap-2">
        <Link href="/joiner/trips" data-track="joiner-trips-filter-all" className={filterClass(!past)} aria-current={past ? undefined : "page"}>{t("all")}</Link>
        <Link href="/joiner/trips?when=past" data-track="joiner-trips-filter-past" className={filterClass(past)} aria-current={past ? "page" : undefined}>{t("past")}</Link>
      </nav>
      {trips.length ? (
        <div className="space-y-4">
          <div id="joiner-trips-list" className="grid gap-4 xl:grid-cols-2">{trips.map((trip) => <JoinerTripCard key={trip.id} trip={trip} />)}</div>
          <UrlPagination meta={meta} listId="joiner-trips-list" />
        </div>
      ) : past ? (
        <div className="rounded-[1.75rem] border border-border bg-muted/40 px-6 py-12 text-center sm:px-10">
          <h2 className="text-xl font-semibold text-foreground">{t("noPast")}</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{t("noPastBody")}</p>
        </div>
      ) : (
        <>
          <div className="grid gap-4 xl:grid-cols-2">{displayTrips.map((trip) => <JoinerTripCard key={trip.id} trip={trip} />)}</div>
          <div className="rounded-[1.75rem] border border-border bg-muted/40 px-6 py-12 text-center sm:px-10">
            <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-primary/10 text-primary"><Compass className="size-7" /></span>
            <h2 className="mt-4 text-xl font-semibold text-foreground">{t("readyTitle")}</h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{t("readyBody")}</p>
            <Link href="/#trips" data-track="joiner-explore-community" className="mt-5 inline-flex rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90">{t("explore")}</Link>
          </div>
        </>
      )}
    </div>
  );
}
