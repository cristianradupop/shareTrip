import {
  PHOTO_MAX_BYTES,
  PHOTO_TYPES,
  RETURN_BEFORE_DEPARTURE,
  TRIP_FIELDS,
  returnBeforeDeparture,
  type FeedTrip,
  type OrganizerTrip,
  type TripFormInput,
} from "server-app/shared";

/** The message when the return date is before the departure date, otherwise undefined (also while either date is empty). */
export const returnDateError = (departure?: string, ret?: string): string | undefined =>
  returnBeforeDeparture(departure, ret) ? RETURN_BEFORE_DEPARTURE : undefined;

/** A trip read from `GET /api/trips/[id]`, in the shape the edit dialog takes (used where the organizer list is not loaded). */
export const feedTripToOrganizerTrip = (trip: FeedTrip): OrganizerTrip => ({
  id: trip.id,
  organizerId: trip.organizerId,
  destinationCity: trip.city,
  destinationCountry: trip.country,
  departureDate: trip.departureDate,
  returnDate: trip.returnDate,
  budgetEstimate: trip.budget,
  currency: trip.currency,
  transport: trip.transport,
  gender: trip.gender,
  theme: trip.theme,
  maxTravelers: trip.maxTravelers,
  status: trip.status,
  createdAt: trip.createdAt,
  photoUrl: trip.photoUrl,
  joined: trip.joined,
  pending: 0,
  accommodationType: trip.accommodation?.type ?? null,
  accommodationStars: trip.accommodation?.stars ?? null,
  accommodationRoomType: trip.accommodation?.roomType ?? null,
  accommodationFacilities: trip.accommodation?.facilities ?? [],
  accommodationLocation: trip.accommodation?.location ?? null,
  accommodationLink: trip.accommodation?.link ?? null,
});

/** The form fields of a trip, as the "Trip details" form expects them. */
export const toTripFormValues = (trip: OrganizerTrip): TripFormInput => ({
  destinationCity: trip.destinationCity,
  destinationCountry: trip.destinationCountry,
  departureDate: trip.departureDate,
  returnDate: trip.returnDate ?? "",
  maxTravelers: trip.maxTravelers,
  gender: trip.gender as TripFormInput["gender"],
  budgetEstimate: trip.budgetEstimate,
  currency: trip.currency as TripFormInput["currency"],
  transport: trip.transport as TripFormInput["transport"],
  theme: trip.theme,
  accommodationType: trip.accommodationType ?? "",
  accommodationStars: trip.accommodationStars === null ? "" : String(trip.accommodationStars),
  accommodationRoomType: trip.accommodationRoomType ?? "",
  accommodationFacilities: trip.accommodationFacilities,
  accommodationLocation: trip.accommodationLocation ?? "",
  accommodationLink: trip.accommodationLink ?? "",
});

/** The multipart body of create/edit: the trip fields as strings, plus the photo when one was chosen. */
export function toTripFormData(values: Partial<Record<(typeof TRIP_FIELDS)[number], unknown>>, photo: File | null): FormData {
  const data = new FormData();
  for (const key of TRIP_FIELDS) {
    if (key === "accommodationFacilities") continue;
    data.append(key, String(values[key] ?? ""));
  }
  // One entry per facility; none selected sends no key (the server reads the repeated key with getAll).
  const facilities = Array.isArray(values.accommodationFacilities) ? values.accommodationFacilities : [];
  for (const facility of facilities) data.append("accommodationFacilities", String(facility));
  if (photo) data.append("photo", photo);
  return data;
}

/** Same rules as the server (JPG/PNG, max 2 MB). Returns a message, or null when the file is fine. */
export function photoFileError(file: { type: string; size: number }): string | null {
  if (!(PHOTO_TYPES as readonly string[]).includes(file.type)) return "Photo must be a JPG or PNG image";
  if (file.size > PHOTO_MAX_BYTES) return "Photo must be 2 MB or smaller";
  return null;
}
