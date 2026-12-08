import { beforeEach, describe, expect, it, vi } from "vitest";
import { ctx, get, reset, state, userSession } from "../helpers";

// GET /api/organizers/[id] is public. @/data/ratings is mocked.
//   getOrganizerPage(id, { page, size }): Promise<OrganizerPageResponse | null>   (null = no such user -> 404)
const data = vi.hoisted(() => ({ getOrganizerPage: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("@/db/client", async () => (await import("../helpers")).dbModule());
vi.mock("@/lib/auth", async () => (await import("../helpers")).authModule());
vi.mock("@/data/ratings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/data/ratings")>()),
  getOrganizerPage: data.getOrganizerPage,
}));

const route = await import("../../app/api/organizers/[id]/route");
const GET = route.GET as (req: Request, c: ReturnType<typeof ctx>) => Promise<Response>;
const call = (id: string, qs = "") => GET(get(`/api/organizers/${id}${qs}`), ctx(id));

const META = { page: 1, size: 10, total: 1, pages: 1 };
const REVIEW = {
  id: "r-1",
  reviewerName: "Una J.",
  createdAt: "2026-12-01T10:00:00.000Z",
  destinationCity: "Lisbon",
  destinationCountry: "Portugal",
  stars: 5,
  comment: null,
};
const PAGE = (hasOrganized = true) => ({
  organizer: {
    id: "org-1",
    name: "Olga O.",
    image: null,
    verified: false,
    hasOrganized,
    rating: { averageRating: 5, count: 1 },
    bio: "Weekend hiker",
    travelStyles: ["nature", "foodie"],
    stats: { tripsOrganized: 2, tripsJoined: 3, memberSince: "2026-03-01T10:00:00.000Z" },
  },
  reviews: [REVIEW],
  ...META,
});

beforeEach(() => {
  reset();
  data.getOrganizerPage.mockReset().mockResolvedValue(PAGE());
});

describe("GET /api/organizers/[id]", () => {
  it("is public: 200 without a session, returned as is", async () => {
    const res = await call("org-1");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(PAGE());
    expect(data.getOrganizerPage).toHaveBeenCalledWith("org-1", { page: 1, size: 10 });
  });

  it("also works with a session", async () => {
    state.session = userSession("someone");
    expect((await call("org-1")).status).toBe(200);
  });

  it("passes a valid page and size, and clamps invalid ones", async () => {
    await call("org-1", "?page=2&size=15");
    expect(data.getOrganizerPage).toHaveBeenLastCalledWith("org-1", { page: 2, size: 15 });
    await call("org-1", "?page=0&size=7");
    expect(data.getOrganizerPage).toHaveBeenLastCalledWith("org-1", { page: 1, size: 10 });
  });

  it("carries the paging meta and star-only reviews (comment null)", async () => {
    const body = await (await call("org-1")).json();
    expect(body).toMatchObject(META);
    expect(body.reviews[0]).toMatchObject({ reviewerName: "Una J.", comment: null, stars: 5 });
  });

  it("reports hasOrganized true and false", async () => {
    expect((await (await call("org-1")).json()).organizer.hasOrganized).toBe(true);
    data.getOrganizerPage.mockResolvedValue(PAGE(false));
    const body = await (await call("org-2")).json();
    expect(body.organizer.hasOrganized).toBe(false);
    expect(body.organizer.rating).toEqual({ averageRating: 5, count: 1 });
  });

  it("404 for an unknown user", async () => {
    data.getOrganizerPage.mockResolvedValue(null);
    const res = await call("org-9");
    expect(res.status).toBe(404);
    expect(await res.json()).toMatchObject({ ok: false });
  });

  it.each(["bad!id", "a b", "x".repeat(65), "a%2Fb", "ünï"])("404 for the malformed id %j before any DB access", async (id) => {
    expect((await call(id)).status).toBe(404);
    expect(data.getOrganizerPage).not.toHaveBeenCalled();
  });

  it("returns bio, travel styles and stats, and no email", async () => {
    const text = await (await call("org-1")).text();
    const body = JSON.parse(text);
    expect(body.organizer.bio).toBe("Weekend hiker");
    expect(body.organizer.travelStyles).toEqual(["nature", "foodie"]);
    expect(body.organizer.stats).toEqual({ tripsOrganized: 2, tripsJoined: 3, memberSince: "2026-03-01T10:00:00.000Z" });
    expect(text).not.toMatch(/email/i);
  });

  it("never exposes an email", async () => {
    expect(await (await call("org-1")).text()).not.toMatch(/email/i);
  });
});
