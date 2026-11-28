import type { JoinerRequest, JoinerTrip, JoinerTripsResponse, SessionUser } from "server-app/shared";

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
  hasApprovedTrip: boolean;
  dismissed: boolean;
}): { steps: { id: "profile" | "request" | "chat"; done: boolean }[]; visible: boolean } {
  const { profileComplete, hasRequested, hasApprovedTrip, dismissed } = input;
  return {
    steps: [
      { id: "profile", done: profileComplete },
      { id: "request", done: hasRequested },
      { id: "chat", done: false },
    ],
    visible: !dismissed && !(profileComplete && hasRequested && hasApprovedTrip),
  };
}

export function badgeLabel(count: number): string | null {
  if (!Number.isFinite(count) || count <= 0) return null;
  return count > 9 ? "9+" : String(count);
}

export function canCancelRequest(status: JoinerRequest["status"]): boolean {
  return status === "pending";
}

export type JoinerTripDetail = {
  id: string;
  destinationCity: string;
  destinationCountry: string;
  departureDate: string;
  returnDate: string | null;
  organizerName: string;
  organizerImage: string | null;
  photoUrl: string | null;
  tripStatus: JoinerTrip["status"] | null;
  myStatus: JoinerRequest["status"];
};

export function findJoinerTrip(
  data: Pick<JoinerTripsResponse, "trips" | "requests">,
  id: string,
): JoinerTripDetail | null {
  const request = data.requests.find((r) => r.tripId === id);
  const trip = data.trips.find((t) => t.id === id);
  if (request) {
    return {
      id,
      destinationCity: request.destinationCity,
      destinationCountry: request.destinationCountry,
      departureDate: request.departureDate,
      returnDate: request.returnDate,
      organizerName: request.organizerName,
      organizerImage: request.organizerImage,
      photoUrl: request.photoUrl,
      tripStatus: trip?.status ?? null,
      myStatus: request.status,
    };
  }
  if (trip) {
    return {
      id,
      destinationCity: trip.destinationCity,
      destinationCountry: trip.destinationCountry,
      departureDate: trip.departureDate,
      returnDate: trip.returnDate,
      organizerName: trip.organizerName,
      organizerImage: null,
      photoUrl: null,
      tripStatus: trip.status,
      myStatus: "approved",
    };
  }
  return null;
}
