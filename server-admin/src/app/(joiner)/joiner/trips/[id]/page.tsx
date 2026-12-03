import { ArrowLeft, CalendarDays, UserRound } from "lucide-react";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { JoinerTripDetailResponse } from "server-app/shared";
import { RequestStatusBadge } from "@/components/joiner/request-status-badge";
import { OrganizerRatingBadge } from "@/components/ratings/organizer-rating-badge";
import { RateOrganizerForm } from "@/components/ratings/rate-organizer-form";
import { TripCover } from "@/components/trips/trip-cover";
import { INTL_LOCALE, type Locale } from "@/i18n/config";
import { countryName } from "@/lib/country-name";
import { apiFetch } from "@/lib/api";
import { formatDateRange } from "@/lib/format";
import { requireUser } from "@/lib/session";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("joiner.meta"))("tripDetail") };
}

export default async function JoinerTripDetailPage({ params }: PageProps<"/joiner/trips/[id]">) {
  await requireUser();
  const t = await getTranslations("joiner");
  const tRating = await getTranslations("rating");
  const intlLocale = INTL_LOCALE[(await getLocale()) as Locale];
  const { id } = await params;
  const res = await apiFetch(`/api/joiner/trips/${encodeURIComponent(id)}`);
  if (res.status === 404) notFound();
  if (!res.ok) throw new Error(`server-app /api/joiner/trips/:id answered ${res.status}`);
  const { trip } = (await res.json()) as JoinerTripDetailResponse;

  const destination = `${trip.destinationCity}, ${countryName(trip.destinationCountry, intlLocale)}`;
  return (
    <div className="space-y-6">
      <Link href="/joiner/requests" data-track="joiner-trip-back" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
        <ArrowLeft className="size-4" /> {t("tripDetail.back")}
      </Link>
      <article className="overflow-hidden rounded-[1.5rem] bg-card ring-1 ring-border">
        <div className="relative h-56 bg-muted sm:h-72">
          <TripCover seed={trip.destinationCity} photoUrl={trip.photoUrl} sizes="(max-width: 1024px) 100vw, 800px" />
        </div>
        <div className="space-y-4 p-6 sm:p-8">
          <h1 className="text-3xl font-semibold tracking-tight text-foreground">{destination}</h1>
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <CalendarDays className="size-4 shrink-0" />
            {formatDateRange(trip.departureDate, trip.returnDate, intlLocale)}
          </p>
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <UserRound className="size-4 shrink-0" />
            {t("organizedBy", { name: trip.organizerName })}
            <OrganizerRatingBadge {...trip.organizerRating} organizerId={trip.organizerId} size="md" />
          </p>
          <div className="flex items-center gap-2 pt-2">
            <span className="text-sm font-medium text-foreground">{t("tripDetail.yourStatus")}</span>
            <RequestStatusBadge status={trip.myStatus} />
          </div>
          {trip.myRating ? (
            <div className="space-y-1 border-t border-border pt-4">
              <h2 className="text-sm font-medium text-foreground">{t("tripDetail.yourReview")}</h2>
              <p className="text-sm font-medium text-amber-600 dark:text-amber-400" aria-label={tRating("outOfFive", { stars: trip.myRating.stars })}>
                {"★".repeat(trip.myRating.stars)}
                <span className="text-muted-foreground">{"★".repeat(5 - trip.myRating.stars)}</span>
              </p>
              {trip.myRating.comment && <p className="whitespace-pre-line text-sm text-muted-foreground">{trip.myRating.comment}</p>}
            </div>
          ) : (
            trip.canRate && (
              <div className="border-t border-border pt-4">
                <h2 className="mb-2 text-sm font-medium text-foreground">{t("tripDetail.rateTitle")}</h2>
                <RateOrganizerForm tripId={trip.id} organizerName={trip.organizerName} />
              </div>
            )
          )}
        </div>
      </article>
    </div>
  );
}
