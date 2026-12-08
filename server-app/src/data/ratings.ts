import "server-only";
import { count, desc, eq, sql } from "drizzle-orm";
import { alias, type AnyPgColumn } from "drizzle-orm/pg-core";
import { db } from "@/db/client";
import { verifiedExpr } from "@/data/identity";
import { organizerRatings, travelerProfiles, tripMembers, trips, user } from "@/db/schema";
import { pageMeta, type Paging } from "@/shared/pagination";
import { isUniqueViolation } from "@/lib/api-auth";
import { buildEvent, recordEvent, tripSubject, type Actor } from "@/lib/audit";
import type { RuleResult } from "@/lib/join-rules";
import type { RatingContext } from "@/lib/rating-rules";
import type { TravelStyle } from "@/lib/validators";
import type { AdminRatingRow, AdminRatingsResponse, MyRating, OrganizerPageResponse, OrganizerRatingSummary } from "@/shared/types";

const todayIso = () => new Date().toISOString().slice(0, 10);

const personName = (u: typeof user) => sql<string>`${u.firstName} || ' ' || left(${u.lastName}, 1) || '.'`;

/** Postgres sends avg() as a numeric string; no ratings gives a null average, otherwise one decimal. */
export function toRatingSummary(average: string | number | null, count: number): OrganizerRatingSummary {
  if (count === 0 || average === null) return { averageRating: null, count };
  return { averageRating: Math.round(Number(average) * 10) / 10, count };
}

/**
 * Average and count of one organizer's ratings as correlated subqueries on `organizerIdColumn` (the trip's organizer).
 * Each is wrapped in an outer sql`` so drizzle keeps the table name of the column in a single-table select.
 * The average stays a raw numeric string (or null); `toRatingSummary` normalizes both.
 */
export function ratingSummaryColumns(organizerIdColumn: AnyPgColumn) {
  return {
    organizerRatingAvg: sql<string | null>`${sql`(select avg(${organizerRatings.stars}) from ${organizerRatings} where ${organizerRatings.organizerId} = ${organizerIdColumn})`}`,
    organizerRatingCount: sql<number>`${sql`(select count(*) from ${organizerRatings} where ${organizerRatings.organizerId} = ${organizerIdColumn})`}`.mapWith(Number),
  };
}

/** Everything the rating rules need about one trip and one user. Null when the trip does not exist. */
export async function loadRatingContext(tripId: string, userId: string): Promise<RatingContext | null> {
  const [row] = await db
    .select({
      organizerId: trips.organizerId,
      status: trips.status,
      departureDate: trips.departureDate,
      returnDate: trips.returnDate,
      isMember: sql<boolean>`${sql`exists (select 1 from ${tripMembers} where ${tripMembers.tripId} = ${trips.id} and ${tripMembers.userId} = ${userId})`}`,
      alreadyRated: sql<boolean>`${sql`exists (select 1 from ${organizerRatings} where ${organizerRatings.tripId} = ${trips.id} and ${organizerRatings.reviewerId} = ${userId})`}`,
    })
    .from(trips)
    .where(eq(trips.id, tripId))
    .limit(1);
  return row ?? null;
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** The audit subject of a trip, read inside the transaction that logs the event. */
async function tripSubjectOf(tx: Tx, tripId: string) {
  const [row] = await tx
    .select({ id: trips.id, destinationCity: trips.destinationCity, destinationCountry: trips.destinationCountry })
    .from(trips)
    .where(eq(trips.id, tripId))
    .limit(1);
  if (!row) throw new Error("audit: trip not found");
  return tripSubject(row);
}

async function userName(tx: Tx, userId: string): Promise<string> {
  const [row] = await tx.select({ name: user.name }).from(user).where(eq(user.id, userId)).limit(1);
  if (!row) throw new Error("audit: user not found");
  return row.name;
}

/** Stores the rating and its audit event in one transaction. The organizer id is copied from the trip. */
export async function createRating(
  tripId: string,
  reviewerId: string,
  input: { stars: number; comment?: string | null },
  actor: Actor,
): Promise<({ ok: true; rating: MyRating }) | Extract<RuleResult, { ok: false }>> {
  try {
    const rating = await db.transaction(async (tx) => {
      const [trip] = await tx.select({ organizerId: trips.organizerId }).from(trips).where(eq(trips.id, tripId)).limit(1);
      if (!trip) throw new Error("rating: trip not found");
      const [row] = await tx
        .insert(organizerRatings)
        .values({ tripId, reviewerId, organizerId: trip.organizerId, stars: input.stars, comment: input.comment ?? null })
        .returning({ stars: organizerRatings.stars, comment: organizerRatings.comment, createdAt: organizerRatings.createdAt });
      const related = { id: trip.organizerId, label: await userName(tx, trip.organizerId) };
      await recordEvent(tx, buildEvent("trip.rated", actor, await tripSubjectOf(tx, tripId), { related }));
      return { stars: row.stars, comment: row.comment, createdAt: row.createdAt.toISOString() };
    });
    return { ok: true, rating };
  } catch (e) {
    if (isUniqueViolation(e)) return { ok: false, status: 409, error: "You already rated this organizer" };
    throw e;
  }
}

/** The public organizer page: header plus one page of reviews. Null when there is no such user. */
export async function getOrganizerPage(organizerId: string, paging: Paging): Promise<OrganizerPageResponse | null> {
  const today = todayIso();
  const finished = sql`coalesce(${trips.returnDate}, ${trips.departureDate}) < ${today}`;
  const [head] = await db
    .select({
      id: user.id,
      name: personName(user),
      image: user.image,
      createdAt: user.createdAt,
      bio: travelerProfiles.bio,
      travelStyles: travelerProfiles.travelStyles,
      verified: sql<boolean>`${verifiedExpr(user.id)}`,
      hasOrganized: sql<boolean>`${sql`exists (select 1 from ${trips} where ${trips.organizerId} = ${user.id})`}`,
      tripsOrganized: sql<number>`${sql`(select count(*) from ${trips} where ${trips.organizerId} = ${user.id} and ${trips.status} <> 'cancelled' and ${finished})`}`.mapWith(Number),
      tripsJoined: sql<number>`${sql`(select count(*) from ${tripMembers} inner join ${trips} on ${trips.id} = ${tripMembers.tripId} where ${tripMembers.userId} = ${user.id} and ${trips.organizerId} <> ${user.id} and ${trips.status} <> 'cancelled' and ${finished})`}`.mapWith(Number),
      ...ratingSummaryColumns(user.id),
    })
    .from(user)
    .leftJoin(travelerProfiles, eq(travelerProfiles.userId, user.id))
    .where(eq(user.id, organizerId))
    .limit(1);
  if (!head) return null;

  const rating = toRatingSummary(head.organizerRatingAvg, head.organizerRatingCount);
  const meta = pageMeta(paging.page, paging.size, rating.count);
  const rows = await db
    .select({
      id: organizerRatings.id,
      reviewerName: personName(user),
      createdAt: organizerRatings.createdAt,
      destinationCity: trips.destinationCity,
      destinationCountry: trips.destinationCountry,
      stars: organizerRatings.stars,
      comment: organizerRatings.comment,
    })
    .from(organizerRatings)
    .innerJoin(user, eq(user.id, organizerRatings.reviewerId))
    .innerJoin(trips, eq(trips.id, organizerRatings.tripId))
    .where(eq(organizerRatings.organizerId, organizerId))
    .orderBy(desc(organizerRatings.createdAt), desc(organizerRatings.id))
    .limit(meta.size)
    .offset((meta.page - 1) * meta.size);

  return {
    organizer: {
      id: head.id,
      name: head.name,
      image: head.image,
      verified: head.verified,
      hasOrganized: head.hasOrganized,
      rating,
      bio: head.bio ?? null,
      travelStyles: (head.travelStyles ?? []) as TravelStyle[],
      stats: {
        tripsOrganized: head.tripsOrganized,
        tripsJoined: head.tripsJoined,
        memberSince: head.createdAt.toISOString(),
      },
    },
    reviews: rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })),
    ...meta,
  };
}

/** One page of every rating for the admin zone, newest first. */
export async function getAdminRatingsPage(paging: Paging): Promise<AdminRatingsResponse> {
  const reviewer = alias(user, "reviewer");
  const organizer = alias(user, "organizer");
  const readPage = (page: number) =>
    db
      .select({
        id: organizerRatings.id,
        createdAt: organizerRatings.createdAt,
        stars: organizerRatings.stars,
        comment: organizerRatings.comment,
        reviewerName: reviewer.name,
        organizerId: organizerRatings.organizerId,
        organizerName: organizer.name,
        tripId: organizerRatings.tripId,
        destinationCity: trips.destinationCity,
        destinationCountry: trips.destinationCountry,
      })
      .from(organizerRatings)
      .innerJoin(reviewer, eq(reviewer.id, organizerRatings.reviewerId))
      .innerJoin(organizer, eq(organizer.id, organizerRatings.organizerId))
      .innerJoin(trips, eq(trips.id, organizerRatings.tripId))
      .orderBy(desc(organizerRatings.createdAt), desc(organizerRatings.id))
      .limit(paging.size)
      .offset((page - 1) * paging.size);

  const [[{ total }], firstRows] = await Promise.all([db.select({ total: count() }).from(organizerRatings), readPage(paging.page)]);
  const meta = pageMeta(paging.page, paging.size, total);
  const rows = meta.page === paging.page ? firstRows : await readPage(meta.page);
  const ratings: AdminRatingRow[] = rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }));
  return { ratings, ...meta };
}

/** Deletes one rating and logs it. False when there is no such rating. */
export async function deleteRating(ratingId: string, actor: Actor): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .delete(organizerRatings)
      .where(eq(organizerRatings.id, ratingId))
      .returning({ tripId: organizerRatings.tripId, reviewerId: organizerRatings.reviewerId });
    if (!row) return false;
    const related = { id: row.reviewerId, label: await userName(tx, row.reviewerId) };
    await recordEvent(tx, buildEvent("trip.rating_deleted", actor, await tripSubjectOf(tx, row.tripId), { related }));
    return true;
  });
}
