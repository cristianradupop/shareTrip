import type { OrganizerRatingSummary } from "server-app/shared";

/** "★ 4.8 (12)", or "New organizer" while nobody has rated yet. */
export function ratingLabel({ averageRating, count }: OrganizerRatingSummary): string {
  if (count === 0 || averageRating === null) return "New organizer";
  return `★ ${averageRating.toFixed(1)} (${count})`;
}

/** A trip is finished once its last day (the return date, or the departure date for a single-day trip) is before `today` (YYYY-MM-DD, UTC). */
export function isTripFinished(trip: { departureDate: string; returnDate: string | null }, today: string): boolean {
  return (trip.returnDate ?? trip.departureDate) < today;
}

/** Message and call to action of the empty organizer page: one voice for a visitor, one for the organizer. */
export function newOrganizerCopy(firstName: string, isSelf: boolean): { message: string; ctaLabel: string; ctaHref: string } {
  if (isSelf) {
    return { message: "Your first adventure is waiting.", ctaLabel: "Organize your first trip", ctaHref: "/organizer" };
  }
  return {
    message: `Every great journey starts with a first step. ${firstName}'s first trip is just around the corner.`,
    ctaLabel: "Explore open trips",
    ctaHref: "/",
  };
}
