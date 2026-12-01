import { beforeEach, describe, expect, it, vi } from "vitest";
import { ctx, reset, send, state, userSession } from "../helpers";

// POST /api/trips/[id]/rating. @/data/ratings is mocked; the rule (lib/rating-rules) runs for real.
// Assumed data layer:
//   loadRatingContext(tripId, userId): Promise<{ organizerId, status, departureDate, returnDate, isMember, alreadyRated } | null>
//   createRating(tripId, reviewerId, { stars, comment: string | null }, actor): Promise<{ ok: true, rating: MyRating } | { ok: false, status, error }>
const data = vi.hoisted(() => ({ loadRatingContext: vi.fn(), createRating: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("@/db/client", async () => (await import("../helpers")).dbModule());
vi.mock("@/lib/auth", async () => (await import("../helpers")).authModule());
vi.mock("@/data/ratings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/data/ratings")>()),
  loadRatingContext: data.loadRatingContext,
  createRating: data.createRating,
}));

const route = await import("../../app/api/trips/[id]/rating/route");
const POST = route.POST as (req: Request, c: ReturnType<typeof ctx>) => Promise<Response>;

const TRIP = "3f2b8c1e-5d4a-4e6f-9a7b-0c1d2e3f4a5b";
const URL_ = `/api/trips/${TRIP}/rating`;
const RATING = { stars: 4, comment: "Great", createdAt: "2026-12-01T10:00:00.000Z" };
const finished = (over: object = {}) => ({
  organizerId: "org-1",
  status: "active",
  departureDate: "2020-01-01",
  returnDate: "2020-01-10",
  isMember: true,
  alreadyRated: false,
  ...over,
});
const post = (body: unknown, headers: Record<string, string> = {}, id = TRIP) => {
  const req = send("POST", `/api/trips/${id}/rating`, body);
  const h = new Headers(req.headers);
  for (const [k, v] of Object.entries(headers)) h.set(k, v);
  return POST(new Request(req.url, { method: "POST", headers: h, body: JSON.stringify(body) }), ctx(id));
};

beforeEach(() => {
  reset();
  state.session = userSession("joiner-1");
  vi.stubEnv("BETTER_AUTH_URL", "https://app.example");
  data.loadRatingContext.mockReset().mockResolvedValue(finished());
  data.createRating.mockReset().mockResolvedValue({ ok: true, rating: RATING });
});

describe("POST /api/trips/[id]/rating", () => {
  it("201 with { ok, rating } and passes the session user, input and actor to createRating", async () => {
    const res = await post({ stars: 4, comment: "Great" });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ ok: true, rating: RATING });
    expect(data.loadRatingContext).toHaveBeenCalledWith(TRIP, "joiner-1");
    expect(data.createRating).toHaveBeenCalledWith(
      TRIP,
      "joiner-1",
      { stars: 4, comment: "Great" },
      expect.objectContaining({ id: "joiner-1", role: "user" }),
    );
  });

  it("stores a trimmed comment, and null for an empty or missing one", async () => {
    await post({ stars: 5, comment: "  Nice  " });
    expect(data.createRating.mock.calls[0][2]).toEqual({ stars: 5, comment: "Nice" });
    await post({ stars: 5, comment: "   " });
    expect(data.createRating.mock.calls[1][2].comment ?? null).toBeNull();
    await post({ stars: 5 });
    expect(data.createRating.mock.calls[2][2].comment ?? null).toBeNull();
  });

  it("never reads the reviewer from the body", async () => {
    await post({ stars: 3, reviewerId: "someone-else", organizerId: "x" });
    expect(data.createRating.mock.calls[0][1]).toBe("joiner-1");
  });

  it("401 without a session, nothing is read or written", async () => {
    state.session = null;
    expect((await post({ stars: 4 })).status).toBe(401);
    expect(data.loadRatingContext).not.toHaveBeenCalled();
    expect(data.createRating).not.toHaveBeenCalled();
  });

  it("403 for a foreign Origin, nothing is read or written", async () => {
    const res = await post({ stars: 4 }, { origin: "https://evil.example" });
    expect(res.status).toBe(403);
    expect(data.loadRatingContext).not.toHaveBeenCalled();
    expect(data.createRating).not.toHaveBeenCalled();
  });

  it("415 for a body that is not JSON", async () => {
    const res = await post({ stars: 4 }, { "content-type": "text/plain" });
    expect(res.status).toBe(415);
    expect(data.createRating).not.toHaveBeenCalled();
  });

  it("404 for a malformed trip id, before any lookup", async () => {
    expect((await post({ stars: 4 }, {}, "not-a-uuid")).status).toBe(404);
    expect(data.loadRatingContext).not.toHaveBeenCalled();
  });

  it("404 when the trip does not exist", async () => {
    data.loadRatingContext.mockResolvedValue(null);
    expect((await post({ stars: 4 })).status).toBe(404);
    expect(data.createRating).not.toHaveBeenCalled();
  });

  it.each([{ stars: 0 }, { stars: 6 }, { stars: 2.5 }, {}, { stars: 4, comment: "a".repeat(501) }])("400 for the invalid body %j", async (body) => {
    const res = await post(body);
    expect(res.status).toBe(400);
    expect(data.createRating).not.toHaveBeenCalled();
  });

  it.each([
    ["the organizer", { organizerId: "joiner-1" }, 403],
    ["a non-member", { isMember: false }, 403],
    ["a cancelled trip", { status: "cancelled" }, 409],
    ["a trip that has not returned", { departureDate: "2099-01-01", returnDate: "2099-01-10" }, 409],
    ["an already rated trip", { alreadyRated: true }, 409],
  ])("%s is refused with %i and nothing is written", async (_n, over, status) => {
    data.loadRatingContext.mockResolvedValue(finished(over));
    const res = await post({ stars: 4 });
    expect(res.status).toBe(status);
    expect(await res.json()).toMatchObject({ ok: false });
    expect(data.createRating).not.toHaveBeenCalled();
  });

  it("allows a trip with no return date whose departure is in the past", async () => {
    data.loadRatingContext.mockResolvedValue(finished({ returnDate: null }));
    expect((await post({ stars: 4 })).status).toBe(201);
  });

  it("409 when createRating loses a race (unique violation)", async () => {
    data.createRating.mockResolvedValue({ ok: false, status: 409, error: "You already rated this organizer" });
    const res = await post({ stars: 4 });
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ ok: false });
  });
});
