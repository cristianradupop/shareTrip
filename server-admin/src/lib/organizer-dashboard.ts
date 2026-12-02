export type TripCardStatus = "active" | "full" | "cancelled" | "completed";

export type Countdown = { kind: "today" } | { kind: "tomorrow" } |{ kind: "days"; days: number };

const DAY_MS = 86_400_000;

/** Today as "YYYY-MM-DD" in UTC, the same calendar the trip dates use. */
export function todayUtc(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/** Whole days from `today` to `date` (both "YYYY-MM-DD", read in UTC); negative once `date` has passed. */
export function daysUntil(date: string, today: string): number {
  return Math.round((Date.parse(`${date.slice(0, 10)}T00:00:00Z`) - Date.parse(`${today.slice(0, 10)}T00:00:00Z`)) / DAY_MS);
}

/** Null for a trip that has already departed. */
export function countdown(departureDate: string, today: string): Countdown | null {
  const days = daysUntil(departureDate, today);
  if (!Number.isFinite(days) || days < 0) return null;
  if (days === 0) return { kind: "today" };
  if (days === 1) return { kind: "tomorrow" };
  return { kind: "days", days };
}

/** The organizer takes a seat, as in the feed (feedCardView) and isTripFull: seats taken = joined + 1. */
export const seatsTaken = (joined: number) => joined + 1;

/** Cancelled wins, then a departed trip is completed, then full (stored, or no seat left), else active. */
export function tripCardStatus(
  trip: { status: string; departureDate: string; joined: number; maxTravelers: number },
  today: string,
): TripCardStatus {
  if (trip.status === "cancelled") return "cancelled";
  if (trip.departureDate < today) return "completed";
  return trip.status === "full" || seatsTaken(trip.joined) >= trip.maxTravelers ? "full" : "active";
}

/** The nearest upcoming trip that is not cancelled, or null. */
export function nextDeparture<T extends { status: string; departureDate: string }>(trips: T[], today: string): T | null {
  let best: T | null = null;
  for (const t of trips) {
    if (t.status === "cancelled" || t.departureDate < today) continue;
    if (!best || t.departureDate < best.departureDate) best = t;
  }
  return best;
}

export function seatPercent(taken: number, total: number): number {
  if (!(total > 0)) return 0;
  return Math.min(Math.max(Math.round((taken / total) * 100), 0), 100);
}
