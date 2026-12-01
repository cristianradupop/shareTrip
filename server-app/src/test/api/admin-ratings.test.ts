import { beforeEach, describe, expect, it, vi } from "vitest";
import { adminSession, ctx, get, reset, send, state, userSession } from "../helpers";

// Admin ratings API. @/data/ratings is mocked.
//   getAdminRatingsPage({ page, size }): Promise<{ ratings: AdminRatingRow[] } & PageMeta>
//   deleteRating(id, adminActor): Promise<boolean>   (false = no such rating -> 404)
const data = vi.hoisted(() => ({ getAdminRatingsPage: vi.fn(), deleteRating: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("@/db/client", async () => (await import("../helpers")).dbModule());
vi.mock("@/lib/auth", async () => (await import("../helpers")).authModule());
vi.mock("@/data/ratings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/data/ratings")>()),
  getAdminRatingsPage: data.getAdminRatingsPage,
  deleteRating: data.deleteRating,
}));

const list = await import("../../app/api/admin/ratings/route");
const item = await import("../../app/api/admin/ratings/[id]/route");
type Handler = (req: Request, c?: unknown) => Promise<Response>;

const RID = "3f2b8c1e-5d4a-4e6f-9a7b-0c1d2e3f4a5b";
const PAGE = { ratings: [{ id: RID, stars: 4 }], page: 1, size: 10, total: 1, pages: 1 };
const del = (headers: Record<string, string> = {}, id = RID) => {
  const req = send("DELETE", `/api/admin/ratings/${id}`);
  const h = new Headers(req.headers);
  for (const [k, v] of Object.entries(headers)) h.set(k, v);
  return (item.DELETE as Handler)(new Request(req.url, { method: "DELETE", headers: h }), ctx(id));
};

beforeEach(() => {
  reset();
  state.session = adminSession("admin-1");
  vi.stubEnv("BETTER_AUTH_URL", "https://app.example");
  data.getAdminRatingsPage.mockReset().mockResolvedValue(PAGE);
  data.deleteRating.mockReset().mockResolvedValue(true);
});

describe("GET /api/admin/ratings", () => {
  const call = (qs = "") => (list.GET as Handler)(get(`/api/admin/ratings${qs}`));

  it("returns the page for an admin", async () => {
    const res = await call("?page=2&size=15");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(PAGE);
    expect(data.getAdminRatingsPage).toHaveBeenCalledWith({ page: 2, size: 15 });
  });

  it("defaults to page 1, size 10", async () => {
    await call();
    expect(data.getAdminRatingsPage).toHaveBeenCalledWith({ page: 1, size: 10 });
  });

  it("403 for a non-admin and 401 without a session, nothing is read", async () => {
    state.session = userSession("u1");
    expect((await call()).status).toBe(403);
    state.session = null;
    expect((await call()).status).toBe(401);
    expect(data.getAdminRatingsPage).not.toHaveBeenCalled();
  });
});

describe("DELETE /api/admin/ratings/[id]", () => {
  it("deletes as the admin actor and returns { ok: true }", async () => {
    const res = await del();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(data.deleteRating).toHaveBeenCalledWith(RID, expect.objectContaining({ id: "admin-1", role: "admin" }));
  });

  it("404 when the rating does not exist", async () => {
    data.deleteRating.mockResolvedValue(false);
    expect((await del()).status).toBe(404);
  });

  it("404 for a malformed id, before touching the data layer", async () => {
    expect((await del({}, "not-a-uuid")).status).toBe(404);
    expect(data.deleteRating).not.toHaveBeenCalled();
  });

  it("403 for a non-admin, 401 without a session", async () => {
    state.session = userSession("u1");
    expect((await del()).status).toBe(403);
    state.session = null;
    expect((await del()).status).toBe(401);
    expect(data.deleteRating).not.toHaveBeenCalled();
  });

  it("403 for a foreign Origin, nothing deleted", async () => {
    expect((await del({ origin: "https://evil.example" })).status).toBe(403);
    expect(data.deleteRating).not.toHaveBeenCalled();
  });

  it("accepts a matching Origin and a request without a body", async () => {
    expect((await del({ origin: "https://app.example" })).status).toBe(200);
  });
});
