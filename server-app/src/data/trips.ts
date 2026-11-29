import "server-only";
import { and, asc, count, desc, eq, getTableColumns, gt, gte, inArray, lt, ne, or, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { tripMembers, tripRequests, trips, user } from "@/db/schema";
import { buildEvent, changedFields, recordEvent, tripSubject, type Actor } from "@/lib/audit";
import { encodeFeedCursor } from "@/lib/feed-params";
import { isTripFull, viewerJoinState, type AccountGender, type RequestStatus } from "@/lib/join-rules";
import type { TripInput } from "@/lib/validators";
import type { JoinerTripsWhen } from "@/shared/paging";
import type {
  FeedTrip,
  JoinerOverview,
  JoinerTrip,
  JoinerTripDetail,
  OrganizerStats,
  OrganizerTrip,
} from "@/shared/types";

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

type PageArgs = { page: number; limit: number };

/** One page of the organizer's trips, newest first, plus the exact total (a separate count so a page past the end still knows it). */
export async function getOrganizerTrips(
  organizerId: string,
  paging: PageArgs,
): Promise<{ trips: OrganizerTrip[]; total: number }> {
  const [rows, [totalRow]] = await Promise.all([
    db
      .select({ ...getTableColumns(trips), joined: joinedExpr, pending: pendingOpen().mapWith(Number) })
      .from(trips)
      .where(eq(trips.organizerId, organizerId))
      .orderBy(desc(trips.createdAt), desc(trips.id))
      .limit(paging.limit)
      .offset((paging.page - 1) * paging.limit),
    db.select({ total: count() }).from(trips).where(eq(trips.organizerId, organizerId)),
  ]);
  return {
    trips: rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })),
    total: totalRow?.total ?? 0,
  };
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

    const fields = changedFields(before, values).map((k) => (k === "photoUrl" ? "photo" : k));
    if (fields.length > 0) {
      await recordEvent(tx, buildEvent("trip.edited", actor, tripSubject(before), { changedFields: fields }));
    }
    return { previousPhotoUrl: before.photoUrl ?? null };
  });
}

export async function getOrganizerStats(organizerId: string): Promise<OrganizerStats> {
  const [row] = await db
    .select({
      trips: count(trips.id),
      participants: sql<number>`coalesce(sum(${joinedExpr}), 0)`.mapWith(Number),
      upcoming: sql<number>`count(*) filter (where ${trips.departureDate} >= ${todayIso()} and ${trips.status} <> 'cancelled')`.mapWith(Number),
      pendingRequests: sql<number>`coalesce(sum(${pendingOpen()}), 0)`.mapWith(Number),
    })
    .from(trips)
    .where(eq(trips.organizerId, organizerId));
  return row ?? { trips: 0, participants: 0, upcoming: 0, pendingRequests: 0 };
}

// ---------------- Joiner dashboard ----------------

/** The joiner's memberships: all of them and the upcoming ones (not cancelled, not yet departed). Past is the complement. */
export async function getJoinerTripCounts(joinerId: string): Promise<{ all: number; upcoming: number }> {
  const [row] = await db
    .select({
      all: count(),
      upcoming: sql<number>`count(*) filter (where ${trips.departureDate} >= ${todayIso()} and ${trips.status} <> 'cancelled')`.mapWith(Number),
    })
    .from(tripMembers)
    .innerJoin(trips, eq(trips.id, tripMembers.tripId))
    .where(eq(tripMembers.userId, joinerId));
  return { all: row?.all ?? 0, upcoming: row?.upcoming ?? 0 };
}

export async function getJoinerOverview(joinerId: string): Promise<JoinerOverview> {
  const [tripCounts, [requestCounts]] = await Promise.all([
    getJoinerTripCounts(joinerId),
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
    trips: tripCounts.all,
    upcoming: tripCounts.upcoming,
    requests: {
      pending: requestCounts?.pending ?? 0,
      approved: requestCounts?.approved ?? 0,
      declined: requestCounts?.declined ?? 0,
    },
  };
}

/** One page of the joiner's trips: upcoming soonest first, past latest first. `counts` covers both views. */
export async function getJoinerTrips(
  joinerId: string,
  { when, ...paging }: PageArgs & { when: JoinerTripsWhen },
): Promise<{ trips: JoinerTrip[]; counts: { upcoming: number; past: number } }> {
  const today = todayIso();
  const upcoming = when === "upcoming";
  const [rows, counts] = await Promise.all([
    db
      .select({
        id: trips.id,
        destinationCity: trips.destinationCity,
        destinationCountry: trips.destinationCountry,
        departureDate: trips.departureDate,
        returnDate: trips.returnDate,
        organizerName: sql<string>`${user.firstName} || ' ' || left(${user.lastName}, 1) || '.'`,
        status: trips.status,
      })
      .from(tripMembers)
      .innerJoin(trips, eq(trips.id, tripMembers.tripId))
      .innerJoin(user, eq(user.id, trips.organizerId))
      .where(
        and(
          eq(tripMembers.userId, joinerId),
          upcoming
            ? and(ne(trips.status, "cancelled"), gte(trips.departureDate, today))
            : or(eq(trips.status, "cancelled"), lt(trips.departureDate, today)),
        ),
      )
      .orderBy(...(upcoming ? [asc(trips.departureDate), asc(trips.id)] : [desc(trips.departureDate), desc(trips.id)]))
      .limit(paging.limit)
      .offset((paging.page - 1) * paging.limit),
    getJoinerTripCounts(joinerId),
  ]);
  return { trips: rows, counts: { upcoming: counts.upcoming, past: counts.all - counts.upcoming } };
}

type JoinerTripDetailRow = Omit<JoinerTripDetail, "myStatus"> & {
  requestStatus: RequestStatus | null;
  isMember: boolean;
};

/** Mirrors the old client-side lookup: a request wins; a membership alone counts as approved and carries no images. Null for neither. */
export function toJoinerTripDetail(r: JoinerTripDetailRow): JoinerTripDetail | null {
  const base = {
    id: r.id,
    destinationCity: r.destinationCity,
    destinationCountry: r.destinationCountry,
    departureDate: r.departureDate,
    returnDate: r.returnDate,
    organizerName: r.organizerName,
  };
  if (r.requestStatus) {
    return {
      ...base,
      organizerImage: r.organizerImage,
      photoUrl: r.photoUrl,
      tripStatus: r.isMember ? r.tripStatus : null,
      myStatus: r.requestStatus,
    };
  }
  if (r.isMember) {
    return { ...base, organizerImage: null, photoUrl: null, tripStatus: r.tripStatus, myStatus: "approved" };
  }
  return null;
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
      tripStatus: trips.status,
      // Outer sql`` keeps the correlation to trips.id qualified (see joinedExpr).
      requestStatus: sql<RequestStatus | null>`${sql`(select ${tripRequests.status} from ${tripRequests} where ${tripRequests.tripId} = ${trips.id} and ${tripRequests.userId} = ${joinerId})`}`,
      isMember: sql<boolean>`${sql`exists (select 1 from ${tripMembers} where ${tripMembers.tripId} = ${trips.id} and ${tripMembers.userId} = ${joinerId})`}`,
    })
    .from(trips)
    .innerJoin(user, eq(user.id, trips.organizerId))
    .where(eq(trips.id, tripId))
    .limit(1);
  return row ? toJoinerTripDetail(row) : null;
}

// ---------------- Community feed ----------------

const feedColumns = {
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
  photoUrl: trips.photoUrl,
};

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

export const FEED_PAGE_SIZE = 20;

type FeedScope = { excludeOrganizerId?: string; viewer?: FeedViewer };

// Trips a visitor can still see: open or full, not yet departed, and not the caller's own.
const visibleConditions = ({ excludeOrganizerId }: FeedScope) => {
  const conditions = [inArray(trips.status, ["active", "full"]), gte(trips.departureDate, todayIso())];
  if (excludeOrganizerId) conditions.push(ne(trips.organizerId, excludeOrganizerId));
  return conditions;
};

export async function getFeed(opts: FeedScope & { city?: string; cursor?: { ts: string; id: string } }) {
  const conditions = visibleConditions(opts);
  if (opts.city) conditions.push(sql`lower(${trips.destinationCity}) = ${opts.city.toLowerCase()}`);

  // Keyset pagination on (created_at, id), newest first; the cursor timestamp keeps microseconds.
  if (opts.cursor) {
    conditions.push(sql`(${trips.createdAt}, ${trips.id}) < (${opts.cursor.ts}::timestamp, ${opts.cursor.id}::uuid)`);
  }

  const rows = await db
    .select({ ...feedColumns, ...viewerColumns(opts.viewer) })
    .from(trips)
    .innerJoin(user, eq(user.id, trips.organizerId))
    .where(and(...conditions))
    .orderBy(desc(trips.createdAt), desc(trips.id))
    .limit(FEED_PAGE_SIZE + 1);

  const hasMore = rows.length > FEED_PAGE_SIZE;
  const page = rows.slice(0, FEED_PAGE_SIZE);
  const last = page.at(-1);
  return {
    trips: page.map((r) => toFeedTrip(r, opts.viewer)),
    nextCursor: hasMore && last ? encodeFeedCursor(last.cursorKey, last.id) : null,
  };
}

/** Trips published after `since` (used by the Refresh button). Newest first. */
export async function getTripsSince(since: Date, city?: string, scope: FeedScope = {}) {
  const conditions = [...visibleConditions(scope), gt(trips.createdAt, since)];
  if (city) conditions.push(sql`lower(${trips.destinationCity}) = ${city.toLowerCase()}`);
  const rows = await db
    .select({ ...feedColumns, ...viewerColumns(scope.viewer) })
    .from(trips)
    .innerJoin(user, eq(user.id, trips.organizerId))
    .where(and(...conditions))
    .orderBy(desc(trips.createdAt), desc(trips.id))
    .limit(50);
  return rows.map((r) => toFeedTrip(r, scope.viewer));
}

/** Cities of the currently visible upcoming trips, for the filter drop-down. */
export async function getActiveCities(scope: FeedScope = {}) {
  const rows = await db
    .select({ city: sql<string>`min(${trips.destinationCity})` })
    .from(trips)
    .where(and(...visibleConditions(scope)))
    .groupBy(sql`lower(${trips.destinationCity})`)
    .orderBy(sql`min(${trips.destinationCity})`);
  return rows.map((r) => r.city);
}


/** Suggested trips for a joiner with no upcoming trips: random public trips excluding their own memberships. */
export async function getSuggestedTrips(joinerId: string, limit: number = 3): Promise<FeedTrip[]> {
  const rows = await db
    .select({ ...feedColumns, ...viewerColumns() })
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


