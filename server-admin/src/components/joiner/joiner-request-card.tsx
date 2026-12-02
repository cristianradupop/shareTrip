import { CalendarDays } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import type { JoinerRequest } from "server-app/shared";
import { CancelRequestButton } from "@/components/joiner/cancel-request-button";
import { OrganizerRatingBadge } from "@/components/ratings/organizer-rating-badge";
import { TripCover } from "@/components/trips/trip-cover";
import { inboxHref } from "@/lib/chat";
import { RequestStatusBadge } from "@/components/joiner/request-status-badge";
import { INTL_LOCALE, type Locale } from "@/i18n/config";
import { countryName } from "@/lib/country-name";
import { formatDateRange } from "@/lib/format";
import { canCancelRequest } from "@/lib/joiner";

export function JoinerRequestCard({ request }: { request: JoinerRequest }) {
  const t = useTranslations("joiner");
  const intlLocale = INTL_LOCALE[useLocale() as Locale];
  const destination = `${request.destinationCity}, ${countryName(request.destinationCountry, intlLocale)}`;
  return (
    <article className="flex flex-col gap-3 rounded-2xl bg-card p-3 ring-1 ring-border sm:flex-row sm:items-center sm:gap-4">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <div className="relative size-16 shrink-0 overflow-hidden rounded-xl bg-muted">
          <TripCover seed={request.destinationCity} photoUrl={request.photoUrl} sizes="64px" />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-base font-semibold tracking-tight">{destination}</h2>
          <p className="mt-0.5 flex items-center gap-1.5 text-sm text-muted-foreground">
            <CalendarDays className="size-4 shrink-0" />
            <span className="truncate">{formatDateRange(request.departureDate, request.returnDate, intlLocale)}</span>
          </p>
          {request.organizerName && (
            <p className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
              <span className="truncate">{t("organizedBy", { name: request.organizerName })}</span>
              <OrganizerRatingBadge {...request.organizerRating} organizerId={request.organizerId} />
            </p>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 sm:justify-end">
        <RequestStatusBadge status={request.status} />
        <Link
          href={`/joiner/trips/${request.tripId}`}
          data-track="joiner-request-view"
          className="inline-flex items-center justify-center rounded-full border border-border bg-background px-4 py-1.5 text-sm font-medium transition-colors hover:bg-muted"
        >
          {t("card.view")}
        </Link>
        <Link
          href={inboxHref("/joiner/messages", { trip: request.tripId })}
          data-track="joiner-request-ask"
          className="inline-flex items-center justify-center rounded-full border border-border bg-background px-4 py-1.5 text-sm font-medium transition-colors hover:bg-muted"
        >
          {t("card.ask")}
        </Link>
        {canCancelRequest(request.status) && <CancelRequestButton tripId={request.tripId} destination={destination} />}
      </div>
    </article>
  );
}
