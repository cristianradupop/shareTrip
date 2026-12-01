import { beforeEach, describe, expect, it, vi } from "vitest";

// Data layer of the ratings. A db fake of its own: every select returns `world.row` (or nothing), every
// delete(...).returning() returns it too, and writes are recorded per table.
const world = vi.hoisted(() => ({
  row: null as Record<string, unknown> | null,
  inserts: [] as { table: unknown; values: unknown }[],
  failRatingInsertWith: null as unknown,
  ratingsTable: null as unknown,
}));

vi.mock("server-only", () => ({}));
vi.mock("@/db/client", () => {
  const chain = (next: () => unknown[], onValues?: (v: unknown) => void, failWith?: () => unknown): unknown => {
    const p: unknown = new Proxy(function () {}, {
      get(_t, prop) {
        if (prop === "then") {
          return (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => {
            const err = failWith?.();
            return (err ? Promise.reject(err) : Promise.resolve(next())).then(res, rej);
          };
        }
        if (prop === "values") return (v: unknown) => (onValues?.(v), p);
        return () => p;
      },
      apply: () => p,
    });
    return p;
  };
  const rows = () => (world.row ? [world.row] : []);
  const tx = {
    select: () => chain(rows),
    update: () => chain(rows),
    delete: () => chain(rows),
    insert: (table: unknown) =>
      chain(
        () => [{ id: "r-1", stars: 4, comment: "Great", createdAt: new Date("2026-12-01T10:00:00Z") }],
        (values) => world.inserts.push({ table, values }),
        () => (table === world.ratingsTable ? world.failRatingInsertWith : null),
      ),
  };
  return { db: { ...tx, transaction: async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx) } };
});

const { auditEvents, organizerRatings } = await import("@/db/schema");
world.ratingsTable = organizerRatings;
const { createRating, deleteRating, getOrganizerPage, toRatingSummary } = await import("./ratings");

const TRIP = "3f2b8c1e-5d4a-4e6f-9a7b-0c1d2e3f4a5b";
const ROW = {
  id: TRIP,
  destinationCity: "Lisbon",
  destinationCountry: "Portugal",
  organizerId: "org-1",
  reviewerId: "u-1",
  tripId: TRIP,
  name: "Olga Organizer",
  organizerName: "Olga Organizer",
};
const events = () => world.inserts.filter((i) => i.table === auditEvents).map((i) => i.values as Record<string, unknown>);

beforeEach(() => {
  world.row = { ...ROW };
  world.inserts.length = 0;
  world.failRatingInsertWith = null;
});

// Assumed: toRatingSummary(average, count); the average arrives from Postgres as a numeric string or null.
describe("toRatingSummary", () => {
  it("gives null average when the count is 0", () => {
    expect(toRatingSummary(null, 0)).toEqual({ averageRating: null, count: 0 });
    expect(toRatingSummary("0", 0)).toEqual({ averageRating: null, count: 0 });
  });
  it("rounds '4.75' to 4.8", () => {
    expect(toRatingSummary("4.75", 4)).toEqual({ averageRating: 4.8, count: 4 });
  });
  it("keeps whole numbers and rounds down", () => {
    expect(toRatingSummary("5.0000", 2)).toEqual({ averageRating: 5, count: 2 });
    expect(toRatingSummary("4.2400", 5)).toEqual({ averageRating: 4.2, count: 5 });
  });
});

// Assumed: createRating(tripId, reviewerId, { stars, comment }, actor) -> { ok: true, rating } | { ok: false, status, error }
describe("createRating", () => {
  const actor = { id: "u-1", name: "Una Joiner", role: "user" as const };

  it("inserts the rating with the organizer id copied from the trip, and a trip.rated event in the same transaction", async () => {
    const r = await createRating(TRIP, "u-1", { stars: 4, comment: "Great" }, actor);
    expect(r).toMatchObject({ ok: true });
    const rating = world.inserts.find((i) => i.table === organizerRatings);
    expect(rating?.values).toMatchObject({ tripId: TRIP, reviewerId: "u-1", organizerId: "org-1", stars: 4, comment: "Great" });
    expect(events()).toHaveLength(1);
    expect(events()[0]).toMatchObject({
      action: "trip.rated",
      category: "trip",
      actorId: "u-1",
      actorRole: "user",
      subjectType: "trip",
      subjectId: TRIP,
      subjectLabel: "Lisbon, Portugal",
      relatedId: "org-1",
    });
  });

  it("never puts the stars or the comment in the audit event", async () => {
    await createRating(TRIP, "u-1", { stars: 4, comment: "Secret words" }, actor);
    const text = JSON.stringify(events());
    expect(text).not.toContain("Secret words");
    expect(events()[0].changedFields).toEqual([]);
  });

  it("answers 409 on a unique violation and writes no event", async () => {
    world.failRatingInsertWith = { code: "23505" };
    const r = await createRating(TRIP, "u-1", { stars: 4, comment: null }, actor);
    expect(r).toMatchObject({ ok: false, status: 409 });
    expect(events()).toHaveLength(0);
  });

  it("rethrows any other database error", async () => {
    world.failRatingInsertWith = { code: "08006" };
    await expect(createRating(TRIP, "u-1", { stars: 4, comment: null }, actor)).rejects.toBeDefined();
  });
});

// Assumed: deleteRating(ratingId, adminActor) -> boolean (false = no such rating)
describe("deleteRating", () => {
  const admin = { id: "admin-1", name: "Ada Admin", role: "admin" as const };

  it("logs trip.rating_deleted with the admin as actor, the trip as subject and the reviewer as related", async () => {
    expect(await deleteRating("r-1", admin)).toBe(true);
    expect(events()).toHaveLength(1);
    expect(events()[0]).toMatchObject({
      action: "trip.rating_deleted",
      category: "trip",
      actorId: "admin-1",
      actorRole: "admin",
      subjectType: "trip",
      subjectId: TRIP,
      relatedId: "u-1",
    });
  });

  it("returns false and logs nothing when there is no such rating", async () => {
    world.row = null;
    expect(await deleteRating("missing", admin)).toBe(false);
    expect(events()).toHaveLength(0);
  });
});

describe("getOrganizerPage", () => {
  it("returns null for an unknown organizer", async () => {
    world.row = null;
    expect(await getOrganizerPage("nobody", { page: 1, size: 10 })).toBeNull();
  });
});
