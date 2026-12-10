import "server-only";
import { and, asc, count, desc, eq, getTableColumns, gt, gte, inArray, lt, lte, ne, sql, type SQL } from "drizzle-orm";
import { db } from "@/db/client";
import { organizerRatings, travelerProfiles, tripMembers, tripRequests, trips, user } from "@/db/schema";
import { verifiedExpr } from "@/data/identity";
import { ratingSummaryColumns, toRatingSummary } from "@/data/ratings";
import { buildEvent, changedFields, recordEvent, tripSubject, type Actor } from "@/lib/audit";
import { encodeFeedCursor, type FeedMonth } from "@/lib/feed-params";
import { isTripFull, viewerJoinState, type AccountGender, type RequestStatus } from "@/lib/join-rules";
import { checkCanRate, isTripFinished } from "@/lib/rating-rules";
import { toAccommodationColumns, type TravelStyle, type TripInput } from "@/lib/validators";
import { DEFAULT_PAGE_SIZE, pageMeta, type Paging } from "@/shared/pagination";
import type { FeedPlace, FeedTrip, JoinerOverview, JoinerTrip, JoinerTripDetail, OrganizerPendingRequest, OrganizerStats, OrganizerTrip, TripAccommodation, TripParticipant } from "@/shared/types";

const todayIso = () => new Date().toISOString().slice(0, 10);

// Number of members (joiners) of one trip, as a correlated subquery so only that trip's rows are read. The organizer is not counted here.
// Nested in an outer sql`` on purpose: drizzle strips table names from top-level columns of single-table selects, which would break the correlation.
const joinedExpr = sql<number>`${sql`(select count(*) from ${tripMembers} where ${tripMembers.tripId} = ${trips.id})`}`.mapWith(Number);

// Pending join requests per trip, for the organizer's badge and requests dialog.
// Only requests that can still be decided count: the trip is not cancelled and has not departed. Built per call because of the date.
// Wrapped in an outer sql`` here (like joinedExpr) so it stays correlated even as a direct select field of a single-table query.
const pendingOpen = () =>
  sql<number>`${sql`case when ${trips.status} <> 'cancelled' and ${trips.departureDate} >= ${todayIso()} then (select count(*) from ${tripRequests} where ${tripRequests.tripId} = ${trips.id} and ${tripRequests.status} = 'pending') else 0 end`}`;

// ---------------- Organizer dashboard ----------------

export async function getOrganizerTrips(organizerId: string, limit?: number): Promise<OrganizerTrip[]> {
  const query = db
    .select({ ...getTableColumns(trips), joined: joinedExpr, pending: pendingOpen().mapWith(Number) })
    .from(trips)
    .where(eq(trips.organizerId, organizerId))
    .orderBy(desc(trips.createdAt), desc(trips.id));
  const rows = await (limit ? query.limit(limit) : query);
  return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }));
}

/** One page of the organizer's trips, newest first. A page past the end gives the last page. */
export async function getOrganizerTripsPage(organizerId: string, paging: Paging) {
  const readPage = (page: number) =>
    db
      .select({ ...getTableColumns(trips), joined: joinedExpr, pending: pendingOpen().mapWith(Number) })
      .from(trips)
      .where(eq(trips.organizerId, organizerId))
      .orderBy(desc(trips.createdAt), desc(trips.id))
      .limit(paging.size)
      .offset((page - 1) * paging.size);

  const [[{ total }], firstRows] = await Promise.all([
    db.select({ total: count() }).from(trips).where(eq(trips.organizerId, organizerId)),
    readPage(paging.page),
  ]);
  const meta = pageMeta(paging.page, paging.size, total);
  const rows = meta.page === paging.page ? firstRows : await readPage(meta.page);
  const items: OrganizerTrip[] = rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }));
  return { items, ...meta };
}

/** The trip as needed for an edit check, only if it belongs to `organizerId`. */
export async function getOrganizerTripForEdit(id: string, organizerId: string) {
  const [row] = await db
    .select({ id: trips.id, status: trips.status, departureDate: trips.departureDate, joined: joinedExpr })
    .from(trips)
    .where(and(eq(trips.id, id), eq(trips.organizerId, organizerId)))
    .limit(1);
  return row ?? null;
}

/**
 * Updates only the form columns and logs trip.edited with the names of the fields that changed, in one transaction.
 * The row is locked first so the diff is against what is really overwritten; no event when nothing changed.
 * `photoUrl` is only written when given (otherwise the photo is kept) and is logged as "photo".
 * Returns the photo URL that was replaced, or null when no editable trip of this organizer matched.
 */
export async function updateOrganizerTrip(
  id: string,
  organizerId: string,
  t: TripInput,
  actor: Actor,
  photoUrl?: string,
): Promise<{ previousPhotoUrl: string | null } | null> {
  const values = {
    destinationCity: t.destinationCity,
    destinationCountry: t.destinationCountry,
    departureDate: t.departureDate,
    returnDate: t.returnDate || null,
    maxTravelers: t.maxTravelers,
    gender: t.gender,
    budgetEstimate: t.budgetEstimate.toFixed(2),
    currency: t.currency,
    transport: t.transport,
    theme: t.theme,
    ...toAccommodationColumns(t),
    ...(photoUrl ? { photoUrl } : {}),
  };
  return db.transaction(async (tx) => {
    const [before] = await tx
      .select(getTableColumns(trips))
      .from(trips)
      .where(and(eq(trips.id, id), eq(trips.organizerId, organizerId), ne(trips.status, "cancelled")))
      .for("update");
    if (!before) return null;

    await tx.update(trips).set(values).where(eq(trips.id, id));

    const fields = changedFields(before, values, ["accommodationFacilities"]).map((k) => (k === "photoUrl" ? "photo" : k));
    if ((before.accommodationFacilities ?? []).join(",") !== values.accommodationFacilities.join(",")) {
      fields.push("accommodationFacilities");
    }
    if (fields.length > 0) {
      await recordEvent(tx, buildEvent("trip.edited", actor, tripSubject(before), { changedFields: fields }));
    }
    return { previousPhotoUrl: before.photoUrl ?? null };
  });
}

/**
 * Cancels one of the organizer's upcoming trips in one transaction: status becomes 'cancelled', every pending request
 * is declined, and trip.cancelled is logged. Members, chat and history stay. The row is locked first.
 */
export async function cancelOrganizerTrip(
  id: string,
  organizerId: string,
  actor: Actor,
  today = todayIso(),
): Promise<"ok" | "not_found" | "not_cancellable"> {
  return db.transaction(async (tx) => {
    const [before] = await tx
      .select({ id: trips.id, destinationCity: trips.destinationCity, destinationCountry: trips.destinationCountry, status: trips.status, departureDate: trips.departureDate })
      .from(trips)
      .where(and(eq(trips.id, id), eq(trips.organizerId, organizerId)))
      .for("update");
    if (!before) return "not_found";
    if (before.status === "cancelled" || before.departureDate < today) return "not_cancellable";

    await tx.update(trips).set({ status: "cancelled" }).where(eq(trips.id, id));
    const declined = await tx
      .update(tripRequests)
      .set({ status: "declined", decidedAt: new Date() })
      .where(and(eq(tripRequests.tripId, id), eq(tripRequests.status, "pending")))
      .returning({ userId: tripRequests.userId });
    await recordEvent(tx, buildEvent("trip.cancelled", actor, tripSubject(before), { autoDeclined: declined.length }));
    return "ok";
  });
}

export async function getOrganizerStats(organizerId: string): Promise<OrganizerStats> {
  const today = todayIso();
  const activeTrip = sql`(${trips.status} in ('active', 'full') and ${trips.departureDate} >= ${today})`;
  const [row] = await db
    .select({
      trips: count(trips.id),
      participants: sql<number>`coalesce(sum(${joinedExpr}), 0)`.mapWith(Number),
      upcoming: sql<number>`count(*) filter (where ${trips.departureDate} >= ${today} and ${trips.status} <> 'cancelled')`.mapWith(Number),
      pendingRequests: sql<number>`coalesce(sum(${pendingOpen()}), 0)`.mapWith(Number),
      activeTrips: sql<number>`count(*) filter (where ${activeTrip})`.mapWith(Number),
      // The organizer takes a seat (isTripFull in lib/join-rules.ts): open = active with a seat left, taken = joined + 1.
      openTrips: sql<number>`count(*) filter (where ${trips.status} = 'active' and ${trips.departureDate} >= ${today} and ${joinedExpr} + 1 < ${trips.maxTravelers})`.mapWith(Number),
      seatsTaken: sql<number>`coalesce(sum(${joinedExpr} + 1) filter (where ${activeTrip}), 0)`.mapWith(Number),
      seatsTotal: sql<number>`coalesce(sum(${trips.maxTravelers}) filter (where ${activeTrip}), 0)`.mapWith(Number),
    })
    .from(trips)
    .where(eq(trips.organizerId, organizerId));
  return row ?? { trips: 0, participants: 0, upcoming: 0, pendingRequests: 0, activeTrips: 0, openTrips: 0, seatsTaken: 0, seatsTotal: 0 };
}

/** The organizer's nearest upcoming trip that is not cancelled (any number of trips), or null. */
export async function getOrganizerNextTrip(organizerId: string): Promise<OrganizerTrip | null> {
  const [row] = await db
    .select({ ...getTableColumns(trips), joined: joinedExpr, pending: pendingOpen().mapWith(Number) })
    .from(trips)
    .where(and(eq(trips.organizerId, organizerId), ne(trips.status, "cancelled"), gte(trips.departureDate, todayIso())))
    .orderBy(asc(trips.departureDate), asc(trips.id))
    .limit(1);
  return row ? { ...row, createdAt: row.createdAt.toISOString() } : null;
}

/** The newest pending requests across the organizer's own trips that can still be decided (not cancelled, not departed), in one query. */
export async function getOrganizerPendingRequests(organizerId: string, limit: number): Promise<OrganizerPendingRequest[]> {
  const rows = await db
    .select({
      tripId: trips.id,
      tripCity: trips.destinationCity,
      tripCountry: trips.destinationCountry,
      userId: user.id,
      name: sql<string>`${user.firstName} || ' ' || left(${user.lastName}, 1) || '.'`,
      image: user.image,
      verified: verifiedExpr(user.id),
      requestedAt: tripRequests.createdAt,
    })
    .from(tripRequests)
    .innerJoin(trips, eq(trips.id, tripRequests.tripId))
    .innerJoin(user, eq(user.id, tripRequests.userId))
    .where(
      and(
        eq(trips.organizerId, organizerId),
        eq(tripRequests.status, "pending"),
        ne(trips.status, "cancelled"),
        gte(trips.departureDate, todayIso()),
      ),
    )
    .orderBy(desc(tripRequests.createdAt), desc(tripRequests.tripId), desc(tripRequests.userId))
    .limit(limit);
  return rows.map((r) => ({ ...r, verified: Boolean(r.verified), requestedAt: r.requestedAt.toISOString() }));
}

// ---------------- Joiner dashboard ----------------

export async function getJoinerOverview(joinerId: string): Promise<JoinerOverview> {
  const [[tripCounts], [requestCounts]] = await Promise.all([
    db
      .select({
        trips: count(),
        upcoming: sql<number>`count(*) filter (where ${trips.status} <> 'cancelled' and ${trips.departureDate} >= ${todayIso()})`.mapWith(Number),
      })
      .from(trips)
      .where(myTrip(joinerId)),
    db
      .select({
        pending: sql<number>`count(*) filter (where ${tripRequests.status} = 'pending')`.mapWith(Number),
        approved: sql<number>`count(*) filter (where ${tripRequests.status} = 'approved')`.mapWith(Number),
        declined: sql<number>`count(*) filter (where ${tripRequests.status} = 'declined')`.mapWith(Number),
      })
      .from(tripRequests)
      .where(eq(tripRequests.userId, joinerId)),
  ]);
  return {
    trips: tripCounts?.trips ?? 0,
    upcoming: tripCounts?.upcoming ?? 0,
    requests: {
      pending: requestCounts?.pending ?? 0,
      approved: requestCounts?.approved ?? 0,
      declined: requestCounts?.declined ?? 0,
    },
  };
}

/**
 * "My trips": the ones the user organizes or joined. The organizer is never a trip_members row (their seat
 * is counted as joined + 1), so lists that read only trip_members missed every trip the user created.
 */
// One uncorrelated IN over a UNION ALL, not `organizer_id = $1 OR exists (...)`: Postgres can't serve an OR
// across two tables with indexes and would scan "trips"; here each side uses its own index
// (trip_members_user_idx, trips_organizer_idx) and the IN becomes a join. A trip is never in both halves.
const myTrip = (userId: string) =>
  sql`${trips.id} in (select ${tripMembers.tripId} from ${tripMembers} where ${eq(tripMembers.userId, userId)} union all select "t"."id" from "trips" "t" where "t"."organizer_id" = ${userId})`;

const joinerTripColumns = (userId: string) => ({
  id: trips.id,
  destinationCity: trips.destinationCity,
  destinationCountry: trips.destinationCountry,
  departureDate: trips.departureDate,
  returnDate: trips.returnDate,
  organizerName: sql<string>`${user.firstName} || ' ' || left(${user.lastName}, 1) || '.'`,
  status: trips.status,
  // Cover for the joiner cards; null falls back to one of the site's travel photos (TripCover).
  photoUrl: trips.photoUrl,
  organizerId: trips.organizerId,
  ...ratingSummaryColumns(trips.organizerId),
  // The joiner's own rating of this trip (null until rated), from the left join on (trip, reviewer).
  myRatingStars: organizerRatings.stars,
  role: sql<"organizer" | "member">`case when ${trips.organizerId} = ${userId} then 'organizer' else 'member' end`,
});

type JoinerTripRow = Omit<JoinerTrip, "organizerRating" | "canRate" | "myRatingStars"> & {
  organizerRatingAvg: string | number | null;
  organizerRatingCount: number;
  myRatingStars: number | null;
};

/**
 * A member may rate once the trip is over (last day before today) and not cancelled, and only while they have
 * not rated it yet — the same rule as checkCanRate. Nobody rates a trip they organize.
 */
export function toJoinerTrip({ organizerRatingAvg, organizerRatingCount, ...rest }: JoinerTripRow, today: string = todayIso()): JoinerTrip {
  const finished = isTripFinished(rest, today);
  return {
    ...rest,
    organizerRating: toRatingSummary(organizerRatingAvg, organizerRatingCount),
    canRate: finished && rest.status !== "cancelled" && rest.myRatingStars == null && rest.role !== "organizer",
  };
}

const myRatingJoin = (joinerId: string) =>
  and(eq(organizerRatings.tripId, trips.id), eq(organizerRatings.reviewerId, joinerId));

/** The joiner's next trips (not cancelled, departing today or later), soonest first. For previews: `limit` is the caller's bound. */
export async function getUpcomingJoinerTrips(joinerId: string, limit: number): Promise<JoinerTrip[]> {
  const rows = await db
    .select(joinerTripColumns(joinerId))
    .from(trips)
    .innerJoin(user, eq(user.id, trips.organizerId))
    .leftJoin(organizerRatings, myRatingJoin(joinerId))
    .where(and(myTrip(joinerId), ne(trips.status, "cancelled"), gte(trips.departureDate, todayIso())))
    .orderBy(asc(trips.departureDate), asc(trips.id))
    .limit(limit);
  return rows.map((r) => toJoinerTrip(r));
}

type JoinerTripDetailRow = Omit<JoinerTripDetail, "tripStatus" | "myStatus" | "organizerRating" | "canRate" | "myRating"> & {
  status: JoinerTrip["status"];
  isMember: boolean;
  requestStatus: RequestStatus | null;
  organizerRatingAvg?: string | number | null;
  organizerRatingCount?: number;
  myRatingStars?: number | null;
  myRatingComment?: string | null;
  myRatingCreatedAt?: Date | null;
};

/** A request wins; a membership alone counts as approved. Null when the joiner has neither. */
export function toJoinerTripDetail(r: JoinerTripDetailRow, joinerId?: string, today: string = todayIso()): JoinerTripDetail | null {
  if (!r.requestStatus && !r.isMember) return null;
  const myRating =
    r.myRatingStars != null && r.myRatingCreatedAt
      ? { stars: r.myRatingStars, comment: r.myRatingComment ?? null, createdAt: r.myRatingCreatedAt.toISOString() }
      : null;
  const canRate = checkCanRate(
    {
      organizerId: r.organizerId,
      status: r.status,
      departureDate: r.departureDate,
      returnDate: r.returnDate,
      isMember: r.isMember,
      alreadyRated: myRating !== null,
    },
    joinerId ?? "",
    today,
  ).ok;
  return {
    id: r.id,
    destinationCity: r.destinationCity,
    destinationCountry: r.destinationCountry,
    departureDate: r.departureDate,
    returnDate: r.returnDate,
    organizerName: r.organizerName,
    organizerImage: r.organizerImage,
    photoUrl: r.photoUrl,
    tripStatus: r.isMember ? r.status : null,
    myStatus: r.requestStatus ?? "approved",
    organizerId: r.organizerId,
    organizerRating: toRatingSummary(r.organizerRatingAvg ?? null, r.organizerRatingCount ?? 0),
    canRate,
    myRating,
  };
}

/** One trip as the joiner sees it, only when they have a request or a membership for it. */
export async function getJoinerTripDetail(tripId: string, joinerId: string): Promise<JoinerTripDetail | null> {
  const [row] = await db
    .select({
      id: trips.id,
      destinationCity: trips.destinationCity,
      destinationCountry: trips.destinationCountry,
      departureDate: trips.departureDate,
      returnDate: trips.returnDate,
      organizerName: sql<string>`${user.firstName} || ' ' || left(${user.lastName}, 1) || '.'`,
      organizerImage: user.image,
      photoUrl: trips.photoUrl,
      status: trips.status,
      organizerId: trips.organizerId,
      ...ratingSummaryColumns(trips.organizerId),
      myRatingStars: organizerRatings.stars,
      myRatingComment: organizerRatings.comment,
      myRatingCreatedAt: organizerRatings.createdAt,
      ...viewerColumns({ id: joinerId, gender: null }),
    })
    .from(trips)
    .innerJoin(user, eq(user.id, trips.organizerId))
    .leftJoin(organizerRatings, and(eq(organizerRatings.tripId, trips.id), eq(organizerRatings.reviewerId, joinerId)))
    .where(eq(trips.id, tripId))
    .limit(1);
  return row ? toJoinerTripDetail(row, joinerId) : null;
}

/**
 * One page of the user's trips (organized or joined), soonest departure first. A page past the end gives the last page.
 * With "past": only finished, not cancelled trips (last day before today), newest first.
 */
export async function getJoinerTripsPage(joinerId: string, paging: Paging, when?: "past") {
  // "Past" = started trips (departure before today), the ones the joiner can rate (see isTripFinished).
  const where =
    when === "past"
      ? and(myTrip(joinerId), ne(trips.status, "cancelled"), lt(trips.departureDate, todayIso()))
      : myTrip(joinerId);
  const order = when === "past" ? [desc(trips.departureDate), desc(trips.id)] : [asc(trips.departureDate), asc(trips.id)];

  const readPage = async (page: number): Promise<JoinerTrip[]> =>
    (
      await db
        .select(joinerTripColumns(joinerId))
        .from(trips)
        .innerJoin(user, eq(user.id, trips.organizerId))
        .leftJoin(organizerRatings, myRatingJoin(joinerId))
        .where(where)
        .orderBy(...order)
        .limit(paging.size)
        .offset((page - 1) * paging.size)
    ).map((r) => toJoinerTrip(r));

  const [[{ total }], firstRows] = await Promise.all([
    db.select({ total: count() }).from(trips).where(where),
    readPage(paging.page),
  ]);
  const meta = pageMeta(paging.page, paging.size, total);
  const items = meta.page === paging.page ? firstRows : await readPage(meta.page);
  return { items, ...meta };
}

// ---------------- Community feed ----------------

// A function: the badge date must be today's at query time, not at module load.
const feedColumns = () => ({
  id: trips.id,
  city: trips.destinationCity,
  country: trips.destinationCountry,
  departureDate: trips.departureDate,
  returnDate: trips.returnDate,
  budget: trips.budgetEstimate,
  currency: trips.currency,
  transport: trips.transport,
  gender: trips.gender,
  theme: trips.theme,
  maxTravelers: trips.maxTravelers,
  status: trips.status,
  createdAt: trips.createdAt,
  // created_at with microseconds: JS Dates keep only milliseconds, which would skip or repeat rows between pages.
  cursorKey: sql<string>`to_char(${trips.createdAt}, 'YYYY-MM-DD"T"HH24:MI:SS.US')`,
  joined: joinedExpr,
  organizerName: sql<string>`${user.firstName} || ' ' || left(${user.lastName}, 1) || '.'`,
  organizerImage: user.image,
  organizerVerified: verifiedExpr(user.id),
  organizerId: trips.organizerId,
  ...ratingSummaryColumns(trips.organizerId),
  photoUrl: trips.photoUrl,
});

type FeedRow = {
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
  status: "active" | "full" | "cancelled";
  createdAt: Date;
  cursorKey: string;
  joined: number;
  organizerName: string;
  organizerImage: string | null;
  organizerVerified?: boolean;
  organizerId: string;
  organizerRatingAvg?: string | number | null;
  organizerRatingCount?: number;
  photoUrl: string | null;
  // Present only when the query was run for a viewer.
  isMember?: boolean;
  requestStatus?: RequestStatus | null;
};

export type FeedViewer = { id: string; gender: AccountGender | null };

// Scalar subqueries for the viewer's own membership and request; constants when there is no viewer.
const viewerColumns = (viewer?: FeedViewer) => ({
  isMember: viewer
    ? sql<boolean>`exists (select 1 from ${tripMembers} where ${tripMembers.tripId} = ${trips.id} and ${tripMembers.userId} = ${viewer.id})`
    : sql<boolean>`false`,
  requestStatus: viewer
    ? sql<RequestStatus | null>`(select ${tripRequests.status} from ${tripRequests} where ${tripRequests.tripId} = ${trips.id} and ${tripRequests.userId} = ${viewer.id})`
    : sql<RequestStatus | null>`null`,
});

export const toFeedTrip = (r: FeedRow, viewer?: FeedViewer): FeedTrip => ({
  id: r.id,
  city: r.city,
  country: r.country,
  departureDate: r.departureDate,
  returnDate: r.returnDate,
  budget: r.budget,
  currency: r.currency,
  transport: r.transport,
  gender: r.gender,
  theme: r.theme,
  maxTravelers: r.maxTravelers,
  status: r.status === "full" ? "full" : "active",
  createdAt: r.createdAt.toISOString(),
  joined: r.joined,
  organizerName: r.organizerName,
  organizerImage: r.organizerImage,
  organizerVerified: Boolean(r.organizerVerified),
  organizerId: r.organizerId,
  organizerRating: toRatingSummary(r.organizerRatingAvg ?? null, r.organizerRatingCount ?? 0),
  photoUrl: r.photoUrl,
  ...(viewer && {
    viewerState: viewerJoinState({
      isMember: Boolean(r.isMember),
      requestStatus: r.requestStatus ?? null,
      full: isTripFull({ status: r.status === "full" ? "full" : "active", joined: r.joined, maxTravelers: r.maxTravelers }),
      tripGender: r.gender as "male" | "female" | "mixed",
      userGender: viewer.gender,
    }),
  }),
});

type FeedScope = { excludeOrganizerId?: string; viewer?: FeedViewer };

// Trips a visitor can still see: open or full, not yet departed, and not the caller's own.
const visibleConditions = ({ excludeOrganizerId }: FeedScope) => {
  const conditions = [inArray(trips.status, ["active", "full"]), gte(trips.departureDate, todayIso())];
  if (excludeOrganizerId) conditions.push(ne(trips.organizerId, excludeOrganizerId));
  return conditions;
};

type FeedFilters = { city?: string; country?: string; month?: FeedMonth };

// Extra WHERE conditions of the feed filters. City and country match case-insensitively; a month matches when the
// trip's date range overlaps it (no return date: the departure day). Dates are ISO strings, never JS Dates, in raw sql.
const filterConditions = ({ city, country, month }: FeedFilters) => {
  const conditions: SQL[] = [];
  if (city) conditions.push(sql`lower(${trips.destinationCity}) = lower(${city})`);
  if (country) conditions.push(sql`lower(${trips.destinationCountry}) = lower(${country})`);
  if (month) {
    conditions.push(lte(trips.departureDate, month.last));
    conditions.push(sql`coalesce(${trips.returnDate}, ${trips.departureDate}) >= ${month.first}`);
  }
  return conditions;
};

export async function getFeed(opts: FeedScope & FeedFilters & { cursor?: { ts: string; id: string }; size?: number }) {
  const size = opts.size ?? DEFAULT_PAGE_SIZE;
  const conditions = [...visibleConditions(opts), ...filterConditions(opts)];

  // Keyset pagination on (created_at, id), newest first; the cursor timestamp keeps microseconds.
  if (opts.cursor) {
    conditions.push(sql`(${trips.createdAt}, ${trips.id}) < (${opts.cursor.ts}::timestamp, ${opts.cursor.id}::uuid)`);
  }

  // A filtered first page also carries the number of matching trips: a window count over the same rows, computed
  // before the limit, in the same statement (no second query; 0 rows means 0 matches because there is no cursor).
  // The unfiltered feed skips it, so its ordered scan on trips_feed_idx still stops after size + 1 rows.
  const withTotal = !opts.cursor && Boolean(opts.city || opts.country || opts.month);
  const total = sql<number>`count(*) over ()`.mapWith(Number);
  const rows = await db
    .select({ ...feedColumns(), ...viewerColumns(opts.viewer), ...(withTotal ? { total } : {}) })
    .from(trips)
    .innerJoin(user, eq(user.id, trips.organizerId))
    .where(and(...conditions))
    .orderBy(desc(trips.createdAt), desc(trips.id))
    .limit(size + 1);

  const hasMore = rows.length > size;
  const page = rows.slice(0, size);
  const last = page.at(-1);
  return {
    trips: page.map((r) => toFeedTrip(r, opts.viewer)),
    nextCursor: hasMore && last ? encodeFeedCursor(last.cursorKey, last.id) : null,
    ...(withTotal ? { total: (rows[0] as { total?: number } | undefined)?.total ?? 0 } : {}),
  };
}

/** Trips published after `since` (used by the Refresh button). Newest first. */
export async function getTripsSince(since: Date, filters: FeedFilters = {}, scope: FeedScope = {}) {
  const conditions = [...visibleConditions(scope), ...filterConditions(filters), gt(trips.createdAt, since)];
  const rows = await db
    .select({ ...feedColumns(), ...viewerColumns(scope.viewer) })
    .from(trips)
    .innerJoin(user, eq(user.id, trips.organizerId))
    .where(and(...conditions))
    .orderBy(desc(trips.createdAt), desc(trips.id))
    .limit(50);
  return rows.map((r) => toFeedTrip(r, scope.viewer));
}

/** One visible trip for the public detail page; the organizer id lets the handler compute `isOwner` (it is also in `trip`, for the badge link). */
export async function getPublicTrip(id: string, viewer?: FeedViewer): Promise<{ trip: FeedTrip; organizerId: string } | null> {
  const [row] = await db
    .select({
      ...feedColumns(),
      ...viewerColumns(viewer),
      accommodationType: trips.accommodationType,
      accommodationStars: trips.accommodationStars,
      accommodationRoomType: trips.accommodationRoomType,
      accommodationFacilities: trips.accommodationFacilities,
      accommodationLocation: trips.accommodationLocation,
      accommodationLink: trips.accommodationLink,
    })
    .from(trips)
    .innerJoin(user, eq(user.id, trips.organizerId))
    .where(and(eq(trips.id, id), ...visibleConditions({})))
    .limit(1);
  if (!row) return null;
  const accommodation: TripAccommodation = {
    type: (row.accommodationType ?? null) as TripAccommodation["type"],
    stars: row.accommodationStars ?? null,
    roomType: (row.accommodationRoomType ?? null) as TripAccommodation["roomType"],
    facilities: (row.accommodationFacilities ?? []) as TripAccommodation["facilities"],
    location: row.accommodationLocation ?? null,
    link: row.accommodationLink ?? null,
  };
  return { trip: { ...toFeedTrip(row, viewer), accommodation }, organizerId: row.organizerId };
}

/** Members who joined a trip (the organizer excluded), oldest first, with public profile fields only. At most 50 fit (max travelers). */
export async function getTripParticipants(tripId: string, organizerId: string): Promise<TripParticipant[]> {
  const rows = await db
    .select({
      id: user.id,
      name: sql<string>`${user.firstName} || ' ' || left(${user.lastName}, 1) || '.'`,
      image: user.image,
      verified: verifiedExpr(user.id),
      travelStyles: travelerProfiles.travelStyles,
    })
    .from(tripMembers)
    .innerJoin(user, eq(user.id, tripMembers.userId))
    .leftJoin(travelerProfiles, eq(travelerProfiles.userId, user.id))
    .where(and(eq(tripMembers.tripId, tripId), ne(tripMembers.userId, organizerId)))
    .orderBy(asc(tripMembers.joinedAt), asc(tripMembers.userId))
    .limit(50);
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    image: r.image,
    verified: r.verified,
    travelStyles: (r.travelStyles ?? []) as TravelStyle[],
  }));
}

/**
 * Cities of the currently visible upcoming trips, for the filter drop-downs: distinct names (`cities`) and distinct
 * city + country pairs (`places`), both sorted by city. One query; `cities` is derived from `places`.
 */
export async function getActiveCities(scope: FeedScope = {}): Promise<{ cities: string[]; places: FeedPlace[] }> {
  const places = await db
    .select({ city: sql<string>`min(${trips.destinationCity})`, country: sql<string>`min(${trips.destinationCountry})` })
    .from(trips)
    .where(and(...visibleConditions(scope)))
    .groupBy(sql`lower(${trips.destinationCity})`, sql`lower(${trips.destinationCountry})`)
    .orderBy(sql`min(${trips.destinationCity})`, sql`min(${trips.destinationCountry})`);
  const seen = new Set<string>();
  const cities: string[] = [];
  for (const p of places) {
    const key = p.city.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      cities.push(p.city);
    }
  }
  return { cities, places };
}


/** Suggested trips for a joiner with no upcoming trips: random public trips excluding their own memberships. */
export async function getSuggestedTrips(joinerId: string, limit: number = 3): Promise<FeedTrip[]> {
  const rows = await db
    .select({ ...feedColumns(), ...viewerColumns() })
    .from(trips)
    .innerJoin(user, eq(user.id, trips.organizerId))
    .where(
      and(
        inArray(trips.status, ["active", "full"]),
        gte(trips.departureDate, todayIso()),
        sql`not exists (
          select 1 from ${tripMembers} where ${tripMembers.tripId} = ${trips.id} and ${tripMembers.userId} = ${joinerId}
        )`,
        sql`not exists (
          select 1 from ${tripRequests} where ${tripRequests.tripId} = ${trips.id} and ${tripRequests.userId} = ${joinerId}
        )`
      )
    )
    .orderBy(asc(trips.departureDate), asc(trips.id))
    .limit(limit);
  return rows.map((r) => toFeedTrip(r as FeedRow));
}


