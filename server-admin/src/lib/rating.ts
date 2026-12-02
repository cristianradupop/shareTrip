/** The average with one decimal in the locale's own format ("4.8", "4,8"). */
export function formatAverage(average: number, locale = "en-US"): string {
  return new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(average);
}

/** A trip is finished once its last day (the return date, or the departure date for a single-day trip) is before `today` (YYYY-MM-DD, UTC). */
export function isTripFinished(trip: { departureDate: string; returnDate: string | null }, today: string): boolean {
  return (trip.returnDate ?? trip.departureDate) < today;
}

/** Voice and link of the empty organizer page; the texts are in the messages (organizer.*). */
export function newOrganizerCopy(_firstName: string, isSelf: boolean): { variant: "self" | "visitor"; ctaHref: string } {
  return isSelf ? { variant: "self", ctaHref: "/organizer" } : { variant: "visitor", ctaHref: "/" };
}
