import { CalendarDays } from "lucide-react";
import Link from "next/link";
import type { JoinerRequest } from "server-app/shared";
import { CancelRequestButton } from "@/components/joiner/cancel-request-button";
import { OrganizerRatingBadge } from "@/components/ratings/organizer-rating-badge";
import { TripCover } from "@/components/trips/trip-cover";
import { inboxHref } from "@/lib/chat";
import { formatDateRange } from "@/lib/format";
import { canCancelRequest } from "@/lib/joiner";

const statusStyles: Record<JoinerRequest["status"], string> = {
  pending: "bg-amber-500/10 text-amber-700 dark:text-amber-300",
  approved: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  declined: "bg-destructive/10 text-destructive",
};

const statusLabels: Record<JoinerRequest["status"], string> = {
  pending: "Awaiting organizer",
  approved: "Approved",
  declined: "Not approved",
};

export function JoinerRequestCard({ request }: { request: JoinerRequest }) {
  const destination = `${request.destinationCity}, ${request.destinationCountry}`;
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
            <span className="truncate">{formatDateRange(request.departureDate, request.returnDate)}</span>
          </p>
          {request.organizerName && (
            <p className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
              <span className="truncate">Organized by {request.organizerName}</span>
              <OrganizerRatingBadge {...request.organizerRating} organizerId={request.organizerId} />
            </p>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 sm:justify-end">
        <span className={`w-fit shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${statusStyles[request.status]}`}>
          {statusLabels[request.status]}
        </span>
        <Link
          href={`/joiner/trips/${request.tripId}`}
          className="inline-flex items-center justify-center rounded-full border border-border bg-background px-4 py-1.5 text-sm font-medium transition-colors hover:bg-muted"
        >
          View trip
        </Link>
        <Link
          href={inboxHref("/joiner/messages", { trip: request.tripId })}
          className="inline-flex items-center justify-center rounded-full border border-border bg-background px-4 py-1.5 text-sm font-medium transition-colors hover:bg-muted"
        >
          Ask organizer
        </Link>
        {canCancelRequest(request.status) && <CancelRequestButton tripId={request.tripId} destination={destination} />}
      </div>
    </article>
  );
}
