import { canEditTrip, type JoinerRequest, type JoinerTrip, type SessionUser } from "server-app/shared";
import { isTripFinished } from "./rating";

export const REQUEST_STATUSES = ["pending", "approved", "declined"] as const;
export const JOINER_TRIP_STATUSES = ["upcoming", "full", "completed", "cancelled"] as const;
export type JoinerTripStatusKey = (typeof JOINER_TRIP_STATUSES)[number];

export const PROFILE_FIELDS_TOTAL = 6;
export const QUICK_GUIDE_STORAGE_KEY = "tt_joiner_guide_dismissed";

type ProfileInput = Pick<SessionUser, "firstName" | "lastName" | "image" | "phone" | "address" | "gender">;

function filled(v: string | null | undefined): boolean {
  return typeof v === "string" && v.trim().length > 0;
}

export function profileStrength(u: ProfileInput) {
  const count = [u.firstName, u.lastName, u.image, u.phone, u.address, u.gender].filter(filled).length;
  return {
    percent: Math.round((count / PROFILE_FIELDS_TOTAL) * 100),
    filled: count,
    total: PROFILE_FIELDS_TOTAL as 6,
    complete: count === PROFILE_FIELDS_TOTAL,
  };
}

export function quickGuideState(input: {
  profileComplete: boolean;
  hasRequested: boolean;
  hasChatted?: boolean;
  dismissed: boolean;
}): { steps: { id: "profile" | "request" | "chat"; done: boolean }[]; visible: boolean } {
  const { profileComplete, hasRequested, hasChatted = false, dismissed } = input;
  return {
    steps: [
      { id: "profile", done: profileComplete },
      { id: "request", done: hasRequested },
      { id: "chat", done: hasChatted },
    ],
    visible: !dismissed && !(profileComplete && hasRequested && hasChatted),
  };
}

export function badgeLabel(count: number): string | null {
  if (!Number.isFinite(count) || count <= 0) return null;
  return count > 9 ? "9+" : String(count);
}

/** Cancelled wins, then a trip that already left is completed (even if it was full), then full, else upcoming. */
export function joinerTripStatus(trip: Pick<JoinerTrip, "status" | "departureDate">, today: string): JoinerTripStatusKey {
  if (trip.status === "cancelled") return "cancelled";
  if (trip.departureDate < today) return "completed";
  return trip.status === "full" ? "full" : "upcoming";
}

export function canCancelRequest(status: JoinerRequest["status"]): boolean {
  return status === "pending";
}

/**
 * What a My Trips card shows besides the basics. A trip the user organizes gets the organizer label, and no
 * View link: that page (/joiner/trips/[id]) only has data for members and requesters.
 */
export function joinerCardView(trip: JoinerTrip, today: string): { organizedByMe: boolean; showView: boolean; showEdit: boolean } {
  const organizedByMe = trip.role === "organizer";
  return {
    organizedByMe,
    showView: !organizedByMe && Boolean(trip.organizerId) && isTripFinished(trip, today),
    // Same rule as the organizer zone (and the PATCH handler): not cancelled, departure today or later.
    showEdit: organizedByMe && canEditTrip(trip, today),
  };
}
