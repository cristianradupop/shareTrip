import { ArrowLeft, CalendarDays, Clock, Users, Wallet } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { cache } from "react";
import { MainNav } from "@/components/main-nav";
import { CancelTripButton } from "@/components/trips/cancel-trip-button";
import { TripCover } from "@/components/trips/trip-cover";
import { TripParticipants } from "@/components/trips/trip-participants";
import { TripDetailJoin } from "@/components/trips/trip-detail-join";
import { TranslatableText } from "@/components/trips/translatable-text";
import { buttonVariants } from "@/components/ui/button";
import { UserAvatar } from "@/components/user-menu";
import { apiFetch } from "@/lib/api";
import { feedCardView } from "@/lib/feed-card";
import { INTL_LOCALE, type Locale } from "@/i18n/config";
import { countryName } from "@/lib/country-name";
import { enumLabel } from "@/i18n/enum-label";
import { formatDateRange, formatDay, formatMoney } from "@/lib/format";
import { accommodationView, metaDescription, tripLengthDays } from "@/lib/trip-detail";
import { TripAccommodation } from "@/components/trips/trip-accommodation";
import { OrganizerRatingBadge } from "@/components/ratings/organizer-rating-badge";
import { VerifiedBadge } from "@/components/verified-badge";
import { cn } from "@/lib/utils";
import type { PublicTripResponse } from "server-app/shared";

// Shared by generateMetadata and the page, so one request serves both.
const loadTrip = cache(async (id: string): Promise<PublicTripResponse> => {
  const res = await apiFetch(`/api/trips/${encodeURIComponent(id)}`);
  if (res.status === 404) notFound();
  if (!res.ok) throw new Error(`server-app /api/trips/:id answered ${res.status}`);
  return (await res.json()) as PublicTripResponse;
});

export async function generateMetadata({ params }: PageProps<"/trips/[id]">): Promise<Metadata> {
  const { id } = await params;
  const { trip } = await loadTrip(id);
  return {
    title: { absolute: `${trip.city}, ${trip.country} · ${(await getTranslations("meta"))("title")}` },
    description: metaDescription(trip.theme),
  };
}

export default async function TripDetailPage({ params }: PageProps<"/trips/[id]">) {
  const { id } = await params;
  const { trip, isOwner, participants } = await loadTrip(id);
  const view = feedCardView(trip);
  const days = tripLengthDays(trip.departureDate, trip.returnDate);
  const [t, tCard, tEnums, locale] = await Promise.all([
    getTranslations("trip"),
    getTranslations("card"),
    getTranslations("enums"),
    getLocale(),
  ]);
  const intl = INTL_LOCALE[locale as Locale];

  const facts: { key: "dates" | "length" | "budget" | "transport" | "group" | "posted"; value: string }[] = [
    { key: "dates", value: formatDateRange(trip.departureDate, trip.returnDate, intl) },
    { key: "length", value: days === null ? t("noReturnDate") : t("days", { count: days }) },
    { key: "budget", value: formatMoney(trip.budget, trip.currency, intl) },
    { key: "transport", value: enumLabel(tEnums, "transport", trip.transport) },
    { key: "group", value: enumLabel(tEnums, "gender", trip.gender) },
    { key: "posted", value: formatDay(trip.createdAt, intl) },
  ];

  return (
    <main className="mx-auto w-full max-w-[1920px] space-y-3 px-3 py-3 sm:space-y-4 sm:px-4 sm:py-4">
      <section
        className={cn(
          "relative isolate flex min-h-[min(60svh,520px)] flex-col overflow-hidden rounded-[2rem] bg-gradient-to-br text-white",
          view.gradient,
        )}
      >
        <TripCover seed={trip.city} photoUrl={trip.photoUrl} sizes="(max-width: 1920px) 100vw, 1920px" className="-z-20" />
        <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-t from-black/80 via-black/20 to-black/45" />
        <MainNav />
        <div className="mt-auto px-5 pb-8 pt-24 sm:px-10 sm:pb-12">
          <h1 className="min-w-0 break-words text-4xl font-semibold leading-[1.05] tracking-tight sm:text-6xl">
            {trip.city}
          </h1>
          <p className="mt-2 min-w-0 break-words text-lg text-white/85">{countryName(trip.country, intl)}</p>
        </div>
      </section>

      <section className="rounded-[2rem] bg-card p-5 text-card-foreground sm:p-8 lg:p-10">
        <Link href="/#trips" className="inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline">
          <ArrowLeft className="size-4" /> {t("back")}
        </Link>

        <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <div className="min-w-0">
            <h2 className="text-sm font-medium text-primary">{t("about")}</h2>
            <div className="mt-3">
              <TranslatableText text={trip.theme} className="whitespace-pre-line break-words text-lg leading-relaxed" googleFallback />
            </div>

            <div className="mt-8 flex items-center gap-3">
              <UserAvatar name={trip.organizerName} image={trip.organizerImage} className="size-10" />
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground">{t("organizedBy")}</p>
                <p className="flex items-center gap-2 font-medium">
                  <span className="truncate">{trip.organizerName}</span>
                  <VerifiedBadge verified={trip.organizerVerified} />
                  <OrganizerRatingBadge {...trip.organizerRating} organizerId={trip.organizerId} size="md" />
                </p>
              </div>
            </div>

            <TripAccommodation view={accommodationView(trip.accommodation)} />

            {participants && <TripParticipants participants={participants} />}
          </div>

          <div className="min-w-0 space-y-6">
            <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-3 rounded-[1.5rem] bg-muted p-5 text-sm">
              {facts.map((f) => (
                <div key={f.key} className="col-span-2 grid grid-cols-subgrid items-baseline">
                  <dt className="flex items-center gap-1.5 text-muted-foreground">
                    {f.key === "dates" && <CalendarDays aria-hidden className="size-4 text-primary" />}
                    {f.key === "length" && <Clock aria-hidden className="size-4 text-primary" />}
                    {f.key === "budget" && <Wallet aria-hidden className="size-4 text-primary" />}
                    {t(f.key)}
                  </dt>
                  <dd className="break-words text-right font-medium">{f.value}</dd>
                </div>
              ))}
            </dl>

            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2 text-xs text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <Users aria-hidden className="size-4" /> {tCard("seatsTaken", { taken: Math.min(view.seatsTaken, view.seatsTotal), total: view.seatsTotal })}
                </span>
                <span className={cn("font-medium", view.isFull ? "text-destructive" : "text-primary")}>
                  {t("seatsLine", {
                    joined: trip.joined,
                    spots: view.isFull ? tCard("full") : tCard("spotsLeft", { count: view.spotsLeft }),
                  })}
                </span>
              </div>
              <div
                role="progressbar"
                aria-label={tCard("seatsProgress")}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={view.fillPercent}
                className="h-1.5 overflow-hidden rounded-full bg-muted"
              >
                <div
                  className={cn("h-full rounded-full", view.isFull ? "bg-destructive" : "bg-primary")}
                  style={{ width: `${view.fillPercent}%` }}
                />
              </div>
            </div>

            {isOwner ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-[1.5rem] ring-1 ring-border p-4">
                <p className="text-sm font-medium">{t("yourTrip")}</p>
                <div className="flex flex-wrap items-center gap-2">
                  {trip.departureDate >= new Date().toISOString().slice(0, 10) && (
                    <CancelTripButton tripId={trip.id} destination={`${trip.city}, ${countryName(trip.country, intl)}`} />
                  )}
                  <Link href="/organizer/trips" className={buttonVariants({ variant: "outline", size: "lg" })}>
                    {t("manage")}
                  </Link>
                </div>
              </div>
            ) : (
              <TripDetailJoin trip={trip} />
            )}
          </div>
        </div>
      </section>
    </main>
  );
}
