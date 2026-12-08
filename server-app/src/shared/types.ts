// JSON-safe types shared by server-app (producer) and server-admin (consumer).
// Keep this file free of `@/` imports: server-admin type-checks it with its own alias.

import type { AuditEventRow } from "./audit";
import type { PageMeta } from "./pagination";
import type {
  AccommodationFacility,
  AccommodationType,
  AccountGender,
  RoomType,
  TravelStyle,
} from "../lib/validators";

/** What the signed-in viewer can do with a feed trip. */
export type JoinState = "join" | "requested" | "declined" | "joined" | "full" | "wrong_gender";

export type TripAccommodation = {
  type: AccommodationType | null;
  stars: number | null;
  roomType: RoomType | null;
  facilities: AccommodationFacility[];
  location: string | null;
  link: string | null;
};

export type FeedTrip = {
  id: string;
  city: string;
  country: string;
  departureDate: string;
  returnDate: string | null;
  budget: string;
  currency: string;
  transport: string;
  gender: string;
  theme: string;
  maxTravelers: number;
  status: "active" | "full";
  createdAt: string;
  joined: number;
  organizerName: string;
  organizerImage: string | null;
  organizerVerified: boolean;
  organizerId: string;
  organizerRating: OrganizerRatingSummary;
  photoUrl: string | null;
  /** Only present on the single-trip read (`getPublicTrip`), never in feed lists. */
  accommodation?: TripAccommodation;
  /** Only present when the request has a session. */
  viewerState?: JoinState;
};

export type OrganizerTrip = {
  id: string;
  organizerId: string;
  destinationCity: string;
  destinationCountry: string;
  departureDate: string;
  returnDate: string | null;
  budgetEstimate: string;
  currency: string;
  transport: string;
  gender: string;
  theme: string;
  maxTravelers: number;
  status: string;
  createdAt: string;
  photoUrl: string | null;
  accommodationType: AccommodationType | null;
  accommodationStars: number | null;
  accommodationRoomType: RoomType | null;
  accommodationFacilities: AccommodationFacility[];
  accommodationLocation: string | null;
  accommodationLink: string | null;
  joined: number;
  pending: number;
};

export type OrganizerStats = {
  trips: number;
  participants: number;
  upcoming: number;
  pendingRequests: number;
  /** Trips with status active/full that have not departed. */
  activeTrips: number;
  /** Of those, the ones still open for joiners (status active). */
  openTrips: number;
  /** Joined members on the active trips, and the sum of their max travelers. */
  seatsTaken: number;
  seatsTotal: number;
};

/** A pending join request on one of the organizer's open trips. */
export type OrganizerPendingRequest = {
  tripId: string;
  tripCity: string;
  tripCountry: string;
  userId: string;
  name: string;
  image: string | null;
  verified: boolean;
  requestedAt: string;
};

/** `GET /api/organizer/stats`: the counters and the nearest upcoming trip (null when none). */
export type OrganizerStatsResponse = { stats: OrganizerStats; nextTrip: OrganizerTrip | null };

export type JoinerOverview = {
  trips: number;
  upcoming: number;
  requests: { pending: number; approved: number; declined: number };
};

export type JoinerOverviewResponse = { overview: JoinerOverview };

export type JoinerTrip = {
  id: string;
  destinationCity: string;
  destinationCountry: string;
  departureDate: string;
  returnDate: string | null;
  organizerName: string;
  status: "active" | "full" | "cancelled";
  photoUrl?: string | null;
  organizerId?: string;
  organizerRating?: OrganizerRatingSummary;
  /** Finished, not cancelled and not yet rated by this joiner: the card offers "Leave a review". */
  canRate?: boolean;
  /** The joiner's own stars for this trip, or null when not rated. */
  myRatingStars?: number | null;
  /** "organizer" for a trip the user created, "member" for one they joined. */
  role?: "organizer" | "member";
};

export type JoinerRequest = {
  tripId: string;
  status: "pending" | "approved" | "declined";
  destinationCity: string;
  destinationCountry: string;
  departureDate: string;
  returnDate: string | null;
  photoUrl: string | null;
  organizerImage: string | null;
  organizerName: string;
  organizerId: string;
  organizerRating: OrganizerRatingSummary;
};

/** A distinct city + country of the visible upcoming trips, for the dependent feed filters. */
export type FeedPlace = { city: string; country: string };

/** `GET /api/feed`; `total` (trips matching the filters) is only on a filtered first page (no cursor, at least one filter). */
export type FeedPage = { trips: FeedTrip[]; nextCursor: string | null; now: string; total?: number };

/** `GET /api/feed/cities`. */
export type FeedCitiesResponse = { cities: string[]; places: FeedPlace[] };

/** A joined member shown on the trip page; only public profile fields. */
export type TripParticipant = { id: string; name: string; image: string | null; verified: boolean; travelStyles: TravelStyle[] };

/** `participants` is present only for a signed-in viewer. */
export type PublicTripResponse = { trip: FeedTrip; isOwner: boolean; participants?: TripParticipant[] };

export type JoinerTripsPreview ={ trips: JoinerTrip[] };

export type JoinerRequestsPreview = { requests: JoinerRequest[] };

export type SuggestedTripsResponse = { suggestedTrips: FeedTrip[] };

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
  organizerId: string;
  organizerRating: OrganizerRatingSummary;
  canRate: boolean;
  myRating: MyRating | null;
};

export type JoinerTripDetailResponse = { trip: JoinerTripDetail };

export type AdminUserRow = {
  id: string;
  username: string | null;
  email: string;
  firstName: string;
  lastName: string;
  phone: string;
  address: string;
  birthDate: string;
  gender: AccountGender | null;
  role: "user" | "admin";
  banned: boolean;
  image: string | null;
  createdAt: string;
  /** Null when the user has no document. Never the image path or the hash. */
  verification: { status: "verified" | "expired"; docType: string; expiresOn: string } | null;
};

export type AdminStats = {
  users: { total: number; active: number; banned: number; admins: number; last7Days: number; last30Days: number };
  trips: { active: number; full: number; cancelled: number; upcoming: number; departed: number };
  requests: { pending: number; approved: number; declined: number };
  members: number;
};

export type AdminTripRow = {
  id: string;
  city: string;
  country: string;
  departureDate: string;
  returnDate: string | null;
  status: "active" | "full" | "cancelled";
  maxTravelers: number;
  members: number;
  budget: string;
  currency: string;
  transport: string;
  gender: string;
  theme: string;
  organizerName: string;
  organizerEmail: string;
  createdAt: string;
};

export type AdminUsersResponse = { users: AdminUserRow[] } & PageMeta;
export type AdminTripsResponse = { trips: AdminTripRow[] } & PageMeta;
export type AdminEventsResponse = { events: AuditEventRow[] } & PageMeta;

export type OrganizerRatingSummary = { averageRating: number | null; count: number };

export type MyRating = { stars: number; comment: string | null; createdAt: string };

export type OrganizerReview = {
  id: string;
  reviewerName: string;
  createdAt: string;
  destinationCity: string;
  destinationCountry: string;
  stars: number;
  comment: string | null;
};

export type TravelerStats = { tripsOrganized: number; tripsJoined: number; memberSince: string };

export type OrganizerPageResponse = {
  organizer: {
    id: string;
    name: string;
    image: string | null;
    verified: boolean;
    hasOrganized: boolean;
    rating: OrganizerRatingSummary;
    bio: string | null;
    travelStyles: TravelStyle[];
    stats: TravelerStats;
  };
  reviews: OrganizerReview[];
} & PageMeta;

export type AdminRatingRow = {
  id: string;
  createdAt: string;
  stars: number;
  comment: string | null;
  reviewerName: string;
  organizerId: string;
  organizerName: string;
  tripId: string;
  destinationCity: string;
  destinationCountry: string;
};

export type AdminRatingsResponse = { ratings: AdminRatingRow[] } & PageMeta;

export type AdminContactMessage = {
  id: string;
  name: string;
  email: string;
  topic: string;
  message: string;
  createdAt: string;
};

export type AdminContactMessagesResponse = { messages: AdminContactMessage[] } & PageMeta;

export type RateTripResponse = { ok: true; rating: MyRating };

export type OrganizerTripsPage = { trips: OrganizerTrip[] } & PageMeta;
export type JoinerTripsPage = { trips: JoinerTrip[] } & PageMeta;
export type JoinerRequestsPage = { requests: JoinerRequest[] } & PageMeta;

export type TripPerson = { userId: string; name: string; image: string | null; age: number; gender: string | null; verified: boolean };

export type TripPeopleResponse = {
  pending: TripPerson[];
  members: TripPerson[];
  pendingMeta: PageMeta;
  membersMeta: PageMeta;
};

export type SessionUser = {
  id: string;
  username: string | null;
  email: string;
  firstName: string;
  lastName: string;
  phone: string;
  address: string;
  birthDate: string;
  gender: AccountGender | null;
  image: string | null;
  role: "user" | "admin";
};

export type ApiResult<T = unknown> = ({ ok: true } & T) | { ok: false; error: string };

