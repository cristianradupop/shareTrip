import { ArrowLeft, CalendarDays, UserRound } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { JoinerRequest, JoinerTripDetailResponse } from "server-app/shared";
import { OrganizerRatingBadge } from "@/components/ratings/organizer-rating-badge";
import { RateOrganizerForm } from "@/components/ratings/rate-organizer-form";
import { TripCover } from "@/components/trips/trip-cover";
import { apiFetch } from "@/lib/api";
import { formatDateRange } from "@/lib/format";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Trip details" };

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

export default async function JoinerTripDetailPage({ params }: PageProps<"/joiner/trips/[id]">) {
  await requireUser();
  const { id } = await params;
  const res = await apiFetch(`/api/joiner/trips/${encodeURIComponent(id)}`);
  if (res.status === 404) notFound();
  if (!res.ok) throw new Error(`server-app /api/joiner/trips/:id answered ${res.status}`);
  const { trip } = (await res.json()) as JoinerTripDetailResponse;

  const destination = `${trip.destinationCity}, ${trip.destinationCountry}`;
  return (
    <div className="space-y-6">
      <Link href="/joiner/requests" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">
        <ArrowLeft className="size-4" /> Back to my requests
      </Link>
      <article className="overflow-hidden rounded-[1.5rem] bg-card ring-1 ring-border">
        <div className="relative h-56 bg-muted sm:h-72">
          <TripCover seed={trip.destinationCity} photoUrl={trip.photoUrl} sizes="(max-width: 1024px) 100vw, 800px" />
        </div>
        <div className="space-y-4 p-6 sm:p-8">
          <h1 className="text-3xl font-semibold tracking-tight text-foreground">{destination}</h1>
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <CalendarDays className="size-4 shrink-0" />
            {formatDateRange(trip.departureDate, trip.returnDate)}
          </p>
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <UserRound className="size-4 shrink-0" />
            Organized by {trip.organizerName}
            <OrganizerRatingBadge {...trip.organizerRating} organizerId={trip.organizerId} size="md" />
          </p>
          <div className="flex items-center gap-2 pt-2">
            <span className="text-sm font-medium text-foreground">Your status</span>
            <span className={`rounded-full px-3 py-1 text-xs font-semibold ${statusStyles[trip.myStatus]}`}>{statusLabels[trip.myStatus]}</span>
          </div>
          {trip.myRating ? (
            <div className="space-y-1 border-t border-border pt-4">
              <h2 className="text-sm font-medium text-foreground">Your review</h2>
              <p className="text-sm font-medium text-amber-600 dark:text-amber-400" aria-label={`${trip.myRating.stars} out of 5 stars`}>
                {"★".repeat(trip.myRating.stars)}
                <span className="text-muted-foreground">{"★".repeat(5 - trip.myRating.stars)}</span>
              </p>
              {trip.myRating.comment && <p className="whitespace-pre-line text-sm text-muted-foreground">{trip.myRating.comment}</p>}
            </div>
          ) : (
            trip.canRate && (
              <div className="border-t border-border pt-4">
                <h2 className="mb-2 text-sm font-medium text-foreground">Rate the organizer</h2>
                <RateOrganizerForm tripId={trip.id} organizerName={trip.organizerName} />
              </div>
            )
          )}
        </div>
      </article>
    </div>
  );
}
