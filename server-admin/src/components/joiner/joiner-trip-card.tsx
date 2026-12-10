import { CalendarDays, Check, MapPin, MessageCircle, Users } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import type { JoinerTrip } from "server-app/shared";
import { OrganizerRatingBadge } from "@/components/ratings/organizer-rating-badge";
import { INTL_LOCALE, type Locale } from "@/i18n/config";
import { countryName } from "@/lib/country-name";
import { inboxHref } from "@/lib/chat";
import { formatDateRange } from "@/lib/format";
import { joinerCardView, joinerTripStatus } from "@/lib/joiner";
import { formatAverage } from "@/lib/rating";
import { EditOrganizedTripButton } from "@/components/joiner/edit-organized-trip-button";
import { ReviewTripDialog } from "@/components/joiner/review-trip-dialog";
import { CancelTripButton } from "@/components/trips/cancel-trip-button";
import { TripCover } from "@/components/trips/trip-cover";

export function JoinerTripCard({ trip }: { trip: JoinerTrip }) {
  const t = useTranslations("joiner");
  const intlLocale = INTL_LOCALE[useLocale() as Locale];
  const today = new Date().toISOString().slice(0, 10);
  const { organizedByMe, showView, showEdit } = joinerCardView(trip, today);
  const label = t(`status.trip.${joinerTripStatus(trip, today)}`);
  return (
    <article className="group overflow-hidden rounded-[1.5rem] bg-card ring-1 ring-border shadow-sm transition-shadow duration-300 hover:shadow-md">
      <div className="relative isolate flex min-h-48 flex-col justify-between overflow-hidden bg-ink p-5 text-white">
        {/* The trip's own cover, else one of the site's travel photos (same photo for the same city). */}
        <div aria-hidden className="absolute inset-0 -z-20">
          <TripCover
            seed={trip.destinationCity}
            photoUrl={trip.photoUrl}
            sizes="(max-width: 1280px) 100vw, 50vw"
            // text-transparent: a cover that fails to load shows the gradient, not its alt text.
            className="text-transparent transition-transform duration-500 ease-out group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100"
          />
        </div>
        <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-t from-black/75 via-black/30 to-black/10" />
        <div className="flex items-start justify-between gap-3">
          <span className="flex size-10 items-center justify-center rounded-full bg-black/30 backdrop-blur-sm"><MapPin className="size-5 text-white" /></span>
          <div className="flex flex-wrap justify-end gap-2">
            {organizedByMe && (
              <span className="rounded-full bg-primary px-3 py-1 text-xs font-semibold text-primary-foreground">{t("card.organizerBadge")}</span>
            )}
            <span className="rounded-full bg-black/40 px-3 py-1 text-xs font-semibold text-white backdrop-blur-sm">{label}</span>
          </div>
        </div>
        <div className="[text-shadow:0_1px_8px_rgb(0_0_0/0.45)]">
          <h3 className="text-2xl font-semibold leading-tight">{trip.destinationCity}</h3>
          <p className="text-sm text-white/85">{countryName(trip.destinationCountry, intlLocale)}</p>
        </div>
      </div>
      <dl className="grid gap-4 p-5 text-sm sm:grid-cols-2 sm:p-6">
        <div className="flex items-start gap-2">
          <CalendarDays className="mt-0.5 size-4 shrink-0 text-primary" />
          <div><dt className="text-xs text-muted-foreground">{t("card.travelDates")}</dt><dd className="mt-0.5 font-medium">{formatDateRange(trip.departureDate, trip.returnDate, intlLocale)}</dd></div>
        </div>
        <div className="flex items-start gap-2">
          <Users className="mt-0.5 size-4 shrink-0 text-primary" />
          <div><dt className="text-xs text-muted-foreground">{t("card.organizer")}</dt><dd className="mt-0.5 flex flex-wrap items-center gap-x-2 font-medium">{trip.organizerName}{trip.organizerRating && <OrganizerRatingBadge {...trip.organizerRating} organizerId={trip.organizerId} />}</dd></div>
        </div>
      </dl>
      {trip.status !== "cancelled" && (
        <div className="flex flex-wrap items-center gap-3 px-5 pb-5 sm:px-6 sm:pb-6">
          {trip.canRate && trip.organizerId && (
            <ReviewTripDialog
              tripId={trip.id}
              destination={`${trip.destinationCity}, ${countryName(trip.destinationCountry, intlLocale)}`}
              organizerName={trip.organizerName}
            />
          )}
          {trip.myRatingStars != null && (
            <span className="inline-flex h-11 items-center gap-1.5 rounded-full bg-emerald-500/10 px-4 text-sm font-semibold text-emerald-700 dark:text-emerald-300">
              <Check className="size-4" aria-hidden />
              {t("card.reviewed", { stars: formatAverage(trip.myRatingStars, intlLocale) })}
            </span>
          )}
          {showEdit && <EditOrganizedTripButton tripId={trip.id} city={trip.destinationCity} />}
          {showEdit && <CancelTripButton tripId={trip.id} destination={`${trip.destinationCity}, ${countryName(trip.destinationCountry, intlLocale)}`} />}
          {showView && (
            <Link
              href={`/joiner/trips/${trip.id}`}
              data-track="joiner-trip-view"
              className="inline-flex h-11 items-center justify-center rounded-full border border-border bg-background px-6 text-sm font-medium transition-colors hover:bg-muted"
            >
              {t("card.view")}
            </Link>
          )}
          <Link
            href={inboxHref("/joiner/messages", { c: trip.id })}
            data-track="joiner-trip-chat"
            className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-full bg-primary px-6 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90"
          >
            <MessageCircle className="size-4" />
            {t("card.chat")}
          </Link>
        </div>
      )}
    </article>
  );
}

