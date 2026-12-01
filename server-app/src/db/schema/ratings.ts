import { check, index, integer, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { user } from "./auth";
import { trips } from "./trips";

// One review of a trip's organizer per (trip, reviewer). organizer_id is copied from trips.organizer_id
// so the average is a single indexed lookup.
export const organizerRatings = pgTable(
  "organizer_ratings",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tripId: uuid("trip_id")
      .notNull()
      .references(() => trips.id, { onDelete: "cascade" }),
    reviewerId: text("reviewer_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    organizerId: text("organizer_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    stars: integer("stars").notNull(),
    comment: text("comment"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    unique("organizer_ratings_trip_reviewer_key").on(t.tripId, t.reviewerId),
    check("organizer_ratings_stars_check", sql`${t.stars} between 1 and 5`),
    index("organizer_ratings_organizer_created_idx").on(
      t.organizerId,
      t.createdAt.desc().nullsFirst(),
      t.id.desc().nullsFirst(),
    ),
  ],
);
