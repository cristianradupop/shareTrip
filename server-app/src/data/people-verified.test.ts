import { beforeEach, describe, expect, it, vi } from "vitest";

// Every select resolves to ROW (a union of the columns the people queries read): the badge flag must be mapped
// to a boolean `verified` and nothing about the document may leave the data layer.
const ROW = {
  total: 1,
  userId: "u1",
  name: "Maria P.",
  image: null,
  birthDate: "1990-01-01",
  gender: "female",
  verified: true as unknown,
  id: "u1",
  docHash: "secret-hash",
  imagePath: "private.jpg",
};
const q = vi.hoisted(() => ({ rows: [] as unknown[] }));

vi.mock("server-only", () => ({}));
vi.mock("@/db/client", () => {
  const p: unknown = new Proxy(function () {}, {
    get(_t, prop) {
      if (prop === "then") return (res: (v: unknown) => unknown) => Promise.resolve(q.rows).then(res);
      return () => p;
    },
    apply: () => p,
  });
  return { db: { select: () => p } };
});

const { listTripPeople } = await import("./requests");

beforeEach(() => {
  q.rows = [ROW];
});

describe("listTripPeople verified flag", () => {
  const paging = { pending: { page: 1, size: 10 }, members: { page: 1, size: 10 } };

  it("maps the flag to a boolean on pending requests and members", async () => {
    const res = await listTripPeople("trip-1", "2026-11-30", paging);
    expect(res.pending[0]).toMatchObject({ userId: "u1", verified: true });
    expect(res.members[0]).toMatchObject({ userId: "u1", verified: true });
  });

  it("is false when the user is not verified or the flag is missing", async () => {
    q.rows = [{ ...ROW, verified: false }];
    expect((await listTripPeople("trip-1", "2026-11-30", paging)).members[0].verified).toBe(false);
    q.rows = [{ ...ROW, verified: undefined }];
    expect((await listTripPeople("trip-1", "2026-11-30", paging)).members[0].verified).toBe(false);
  });

  it("never exposes the hash or the image path", async () => {
    const text = JSON.stringify(await listTripPeople("trip-1", "2026-11-30", paging));
    expect(text).not.toContain("secret-hash");
    expect(text).not.toContain("private.jpg");
  });
});
