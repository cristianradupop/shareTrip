import { PgDialect } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

// getPublicTrip at the data layer. The db fake records the WHERE clause and the limit of the query and answers
// with `seen.rows`; the WHERE is rendered with PgDialect to check the conditions and their bound parameters.
const seen = vi.hoisted(() => ({ where: undefined as unknown, limit: undefined as number | undefined, rows: [] as unknown[] }));

vi.mock("server-only", () => ({}));
vi.mock("@/db/client", () => {
  const p: unknown = new Proxy(function () {}, {
    get(_t, prop) {
      if (prop === "then") return (res: (v: unknown) => unknown) => Promise.resolve(seen.rows).then(res);
      if (prop === "where") return (w: unknown) => ((seen.where = w), p);
      if (prop === "limit") return (n: number) => ((seen.limit = n), p);
      return () => p;
    },
    apply: () => p,
  });
  return { db: { select: () => p } };
});

const { getPublicTrip, getTripParticipants } = await import("./trips");

const dialect = new PgDialect();
const renderWhere = () => {
  const q = dialect.sqlToQuery(sql`${seen.where as never}`);
  return { text: q.sql.replace(/\s+/g, " "), params: q.params };
};
const today = () => new Date().toISOString().slice(0, 10);

const row = {
  id: "t1",
  city: "Lisbon",
  country: "Portugal",
  departureDate: "2027-03-05",
  returnDate: null,
  budget: "500",
  currency: "EUR",
  transport: "plane",
  gender: "mixed",
  theme: "x",
  maxTravelers: 4,
  status: "active" as const,
  createdAt: new Date("2026-11-19T10:00:00.000Z"),
  cursorKey: "2026-11-19T10:00:00.000000",
  joined: 2,
  organizerName: "Ana P.",
  organizerImage: null,
  photoUrl: null,
  email: "ana@test.dev",
  organizerId: "user-1",
  isMember: false,
  requestStatus: null,
};

beforeEach(() => {
  seen.where = undefined;
  seen.limit = undefined;
  seen.rows = [];
});

describe("getPublicTrip", () => {
  it("filters by the given trip id as a bound parameter", async () => {
    await getPublicTrip("trip-abc");
    const { text, params } = renderWhere();
    expect(text).toContain(`"trips"."id" = $`);
    expect(params).toContain("trip-abc");
  });

  it("applies the feed visibility: active/full status and departure today or later", async () => {
    await getPublicTrip("trip-abc");
    const { text, params } = renderWhere();
    expect(text).toContain(`"trips"."status" in (`);
    expect(params).toEqual(expect.arrayContaining(["active", "full"]));
    expect(text).toContain(`"trips"."departure_date" >= $`);
    expect(params).toContain(today());
  });

  it("does not exclude the organizer (no organizer_id condition)", async () => {
    await getPublicTrip("trip-abc", { id: "user-1", gender: null });
    const { text } = renderWhere();
    expect(text).not.toContain("organizer_id");
    expect(text).not.toContain("<>");
  });

  it("selects with limit 1", async () => {
    await getPublicTrip("trip-abc");
    expect(seen.limit).toBe(1);
  });

  it("returns null when no row matches", async () => {
    seen.rows = [];
    expect(await getPublicTrip("missing")).toBeNull();
  });

  it("returns the feed-mapped trip and the organizer id otherwise", async () => {
    seen.rows = [row];
    const res = await getPublicTrip("t1");
    expect(res?.organizerId).toBe("user-1");
    expect(res?.trip).toMatchObject({ id: "t1", city: "Lisbon", joined: 2, organizerName: "Ana P.", status: "active" });
    expect(res?.trip.organizerId).toBe("user-1");
    expect(res?.trip).not.toHaveProperty("email");
  });
});

describe("getPublicTrip accommodation", () => {
  it("maps the accommodation columns to trip.accommodation", async () => {
    seen.rows = [
      {
        ...row,
        accommodationType: "hotel",
        accommodationStars: 4,
        accommodationRoomType: "double",
        accommodationFacilities: ["wifi", "pool"],
        accommodationLocation: "Rua Augusta 1",
        accommodationLink: "https://example.com/h",
      },
    ];
    const res = await getPublicTrip("t1");
    expect(res?.trip.accommodation).toEqual({
      type: "hotel",
      stars: 4,
      roomType: "double",
      facilities: ["wifi", "pool"],
      location: "Rua Augusta 1",
      link: "https://example.com/h",
    });
  });

  it("gives nulls and [] for a row without accommodation columns", async () => {
    seen.rows = [row];
    const res = await getPublicTrip("t1");
    expect(res?.trip.accommodation).toEqual({ type: null, stars: null, roomType: null, facilities: [], location: null, link: null });
  });

  it("maps null columns and a null facilities array to nulls and []", async () => {
    seen.rows = [
      {
        ...row,
        accommodationType: null,
        accommodationStars: null,
        accommodationRoomType: null,
        accommodationFacilities: null,
        accommodationLocation: null,
        accommodationLink: null,
      },
    ];
    const res = await getPublicTrip("t1");
    expect(res?.trip.accommodation).toEqual({ type: null, stars: null, roomType: null, facilities: [], location: null, link: null });
  });

  it("keeps the raw column names out of the trip", async () => {
    seen.rows = [{ ...row, accommodationType: "hotel", accommodationFacilities: ["wifi"] }];
    const res = await getPublicTrip("t1");
    expect(res?.trip).not.toHaveProperty("accommodationType");
    expect(res?.trip).not.toHaveProperty("accommodationFacilities");
  });
});

describe("getTripParticipants", () => {
  const member = { id: "u2", name: "Ion P.", image: null, verified: true, travelStyles: ["budget"] };

  it("maps null travel styles to []", async () => {
    seen.rows = [{ ...member, travelStyles: null }];
    const res = await getTripParticipants("t1", "user-1");
    expect(res[0].travelStyles).toEqual([]);
  });

  it("returns exactly id, name, image, verified, travelStyles", async () => {
    seen.rows = [{ ...member, email: "x@test.dev", phone: "1" }];
    const res = await getTripParticipants("t1", "user-1");
    expect(Object.keys(res[0]).sort()).toEqual(["id", "image", "name", "travelStyles", "verified"]);
    expect(res[0]).toEqual(member);
  });

  it("returns [] for zero rows", async () => {
    seen.rows = [];
    expect(await getTripParticipants("t1", "user-1")).toEqual([]);
  });
});
