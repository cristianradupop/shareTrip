// Demo scenario for organizer ratings: three finished trips of demo organizers, demo joiners as approved
// members, and reviews written through the same rules and data function as POST /api/trips/[id]/rating
// (so each one is audited as `trip.rated`). Alex reviews Vienna but not Prague, so a reviewer can be shown
// live in the app (sign in as alex → Trips → Past trips → Prague → Rate organizer).
// Needs the demo users (pnpm db:seed-demo) and migration 0009. Safe to repeat: trips are matched by
// organizer, city and theme, members are insert-or-skip, and an existing review is left as it is.
// Run: pnpm db:seed-ratings  (add --dry-run to only report; the first line says the mode).
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db/client";
import { tripMembers, trips, user } from "@/db/schema";
import { createRating, loadRatingContext } from "@/data/ratings";
import { buildEvent, recordEvent, tripSubject, type Actor } from "@/lib/audit";
import { checkCanRate } from "@/lib/rating-rules";

type Review = { by: string; stars: number; comment?: string };
type ScenarioTrip = {
  organizer: string;
  city: string;
  country: string;
  startDaysAgo: number;
  days: number;
  theme: string;
  members: string[];
  reviews: Review[];
};

const scenario: ScenarioTrip[] = [
  {
    organizer: "maria",
    city: "Lisbon",
    country: "Portugal",
    startDaysAgo: 45,
    days: 5,
    theme: "Alfama walks, Sintra day trip and pasteis de nata tasting.",
    members: ["ioana", "elena", "vlad"],
    reviews: [
      { by: "ioana", stars: 5, comment: "Maria planned everything perfectly: great hostel, no rush, and she knew the best viewpoints." },
      { by: "elena", stars: 5, comment: "Friendly group and a very clear plan every day. Would travel with her again." },
      { by: "vlad", stars: 4 },
    ],
  },
  {
    organizer: "andrei",
    city: "Prague",
    country: "Czech Republic",
    startDaysAgo: 30,
    days: 3,
    theme: "Old Town, Prague Castle at sunset and a Vltava boat ride.",
    members: ["alex", "radu", "ana"],
    reviews: [
      { by: "radu", stars: 4, comment: "Good itinerary and fair cost split. The first day was a bit packed." },
      { by: "ana", stars: 5, comment: "Andrei answered every question in the chat before we left. Super organized." },
    ],
  },
  {
    organizer: "radu",
    city: "Vienna",
    country: "Austria",
    startDaysAgo: 20,
    days: 2,
    theme: "Museums, Naschmarkt brunch and an evening at the opera.",
    members: ["alex", "maria"],
    reviews: [
      { by: "alex", stars: 5, comment: "Radu booked the opera tickets early and kept the budget exactly as announced." },
      { by: "maria", stars: 4, comment: "Relaxed pace and nice people. Great weekend." },
    ],
  },
];

const iso = (d: Date) => d.toISOString().slice(0, 10);
const daysAgo = (n: number) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - n);
  return iso(d);
};

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  console.log(`Mode: ${dryRun ? "dry run" : "write"}`);
  const today = iso(new Date());

  const usernames = [...new Set(scenario.flatMap((t) => [t.organizer, ...t.members]))];
  const people = await db
    .select({ id: user.id, username: user.username, name: user.name })
    .from(user)
    .where(inArray(user.username, usernames));
  const byName = new Map(people.map((p) => [p.username, p]));
  const missing = usernames.filter((u) => !byName.has(u));
  if (missing.length) {
    console.error(`Missing demo users: ${missing.join(", ")}. Run pnpm db:seed-demo first.`);
    process.exit(1);
  }
  const person = (username: string) => byName.get(username)!;
  const actorOf = (username: string): Actor => ({ id: person(username).id, name: person(username).name, role: "user" });

  let tripsCreated = 0, membersAdded = 0, reviewsCreated = 0, reviewsSkipped = 0;

  for (const t of scenario) {
    const organizer = person(t.organizer);
    const label = `${t.city} (${organizer.name})`;
    const [existing] = await db
      .select({ id: trips.id })
      .from(trips)
      .where(and(eq(trips.organizerId, organizer.id), eq(trips.destinationCity, t.city), eq(trips.theme, t.theme)))
      .limit(1);

    let tripId = existing?.id;
    if (!tripId) {
      if (dryRun) {
        console.log(`would create finished trip ${label}, ${t.members.length} members, ${t.reviews.length} reviews`);
        tripsCreated++;
        continue;
      }
      tripId = await db.transaction(async (tx) => {
        const [row] = await tx
          .insert(trips)
          .values({
            organizerId: organizer.id,
            destinationCity: t.city,
            destinationCountry: t.country,
            departureDate: daysAgo(t.startDaysAgo),
            returnDate: daysAgo(t.startDaysAgo - t.days),
            maxTravelers: t.members.length + 3,
            gender: "mixed",
            budgetEstimate: "400",
            currency: "EUR",
            transport: "plane",
            theme: t.theme,
            photoUrl: null, // automatic photo; next/image only allows Supabase trip covers
          })
          .returning({ id: trips.id, destinationCity: trips.destinationCity, destinationCountry: trips.destinationCountry });
        await recordEvent(tx, buildEvent("trip.created", actorOf(t.organizer), tripSubject(row)));
        return row.id;
      });
      tripsCreated++;
      console.log(`created finished trip ${label}`);
    }

    for (const m of t.members) {
      if (dryRun) continue;
      const added = await db
        .insert(tripMembers)
        .values({ tripId, userId: person(m).id })
        .onConflictDoNothing()
        .returning({ userId: tripMembers.userId });
      if (added.length) {
        membersAdded++;
        const [subject] = await db
          .select({ id: trips.id, destinationCity: trips.destinationCity, destinationCountry: trips.destinationCountry })
          .from(trips)
          .where(eq(trips.id, tripId));
        await recordEvent(db, buildEvent("trip.approved", actorOf(t.organizer), tripSubject(subject), {
          related: { id: person(m).id, label: person(m).name },
        }));
      }
    }

    for (const r of t.reviews) {
      const reviewer = person(r.by);
      const ctx = await loadRatingContext(tripId, reviewer.id);
      if (!ctx) throw new Error(`trip ${label} not found`);
      if (ctx.alreadyRated) {
        reviewsSkipped++;
        continue;
      }
      const rule = checkCanRate(ctx, reviewer.id, today);
      if (!rule.ok) throw new Error(`${r.by} cannot rate ${label}: ${rule.error}`);
      if (dryRun) {
        console.log(`would add review by ${r.by} on ${label}: ${r.stars} stars`);
        reviewsCreated++;
        continue;
      }
      const res = await createRating(tripId, reviewer.id, { stars: r.stars, comment: r.comment ?? null }, actorOf(r.by));
      if (!res.ok) {
        reviewsSkipped++;
        continue;
      }
      reviewsCreated++;
      console.log(`review by ${r.by} on ${label}: ${r.stars} stars`);
    }
  }

  console.log(
    `${dryRun ? "Would create" : "Created"} ${tripsCreated} trips, ${membersAdded} memberships, ${reviewsCreated} reviews; ${reviewsSkipped} reviews already there.`,
  );
  console.log("Live demo: sign in as alex → Trips → Past trips → Prague → Rate organizer.");
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
