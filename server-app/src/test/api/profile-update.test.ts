import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/client";
import { birthDateBounds } from "@/lib/validators";
import { auditEvents, travelerProfiles, tripMembers, tripRequests } from "@/db/schema";
import { jpgFile, reset, send, sendForm, state } from "../helpers";

const storage = vi.hoisted(() => ({
  upload: vi.fn(async (): Promise<{ ok: true; url: string } | { ok: false; error: string }> => ({
    ok: true,
    url: "https://abc.supabase.co/storage/v1/object/public/profile-photos/new.jpg",
  })),
  remove: vi.fn(async () => undefined),
  removeId: vi.fn(async (_p: string) => undefined),
  clear: vi.fn(async (..._a: unknown[]) => undefined),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/db/client", async () => (await import("../helpers")).dbModule());
vi.mock("@/lib/auth", async () => (await import("../helpers")).authModule());
vi.mock("@/lib/storage", () => ({
  uploadProfilePhoto: storage.upload,
  deleteProfilePhoto: storage.remove,
  deleteIdDocument: storage.removeId,
}));
vi.mock("@/data/identity", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/data/identity")>()),
  deleteVerification: storage.clear,
}));

const profile = await import("../../app/api/profile/route");
type Handler = (req: Request) => Promise<Response>;
const patch = profile.PATCH as Handler;

const OLD_PHOTO = "https://abc.supabase.co/storage/v1/object/public/profile-photos/old.jpg";
const row = (over: object = {}) => ({
  id: "profile-owner",
  name: "Jamie Traveler",
  firstName: "Jamie",
  lastName: "Traveler",
  email: "jamie@example.test",
  username: "jamie",
  phone: "+12025550101",
  address: "Sample City",
  birthDate: "1995-05-12",
  gender: "female",
  image: OLD_PHOTO,
  role: "user",
  ...over,
});
const events = () => state.inserts.filter((i) => i.table === auditEvents).map((i) => i.values as Record<string, unknown>);

function withOrigin(req: Request, origin: string) {
  const headers = new Headers(req.headers);
  headers.set("origin", origin);
  return new Request(req.url, {
    method: req.method,
    headers,
    body: req.body,
    duplex: "half",
  } as RequestInit);
}

beforeEach(() => {
  reset();
  state.session = {
    user: { id: "profile-owner", name: "Jamie Traveler", email: "jamie@example.test", role: "user" },
    session: { id: "session-1" },
  };
  state.result = [row()];
  storage.upload.mockReset();
  storage.upload.mockResolvedValue({
    ok: true,
    url: "https://abc.supabase.co/storage/v1/object/public/profile-photos/new.jpg",
  });
  storage.remove.mockReset();
  storage.remove.mockResolvedValue(undefined);
});

afterEach(() => vi.restoreAllMocks());

describe("PATCH /api/profile", () => {
  it("preserves the gender-only JSON contract", async () => {
    const res = await patch(send("PATCH", "/api/profile", { gender: "male" }));
    expect(res.status).toBe(200);
    expect(state.sets).toContainEqual({ gender: "male" });
    expect(events()[0]).toMatchObject({ action: "account.edited", changedFields: ["gender"] });
    expect(storage.upload).not.toHaveBeenCalled();
  });

  it("updates basic fields and audits only changed field names", async () => {
    const res = await patch(sendForm("PATCH", "/api/profile", {
      firstName: "  Alex ",
      lastName: " Popescu ",
      phone: "+40721000111",
      address: "Cluj",
      gender: "male",
      username: "attacker",
      email: "attacker@example.test",
    }));
    expect(res.status).toBe(200);
    expect(state.sets).toContainEqual({
      firstName: "Alex",
      lastName: "Popescu",
      name: "Alex Popescu",
      phone: "+40721000111",
      address: "Cluj",
      gender: "male",
    });
    expect(events()).toHaveLength(1);
    expect([...(events()[0].changedFields as string[])].sort()).toEqual([
      "address",
      "firstName",
      "gender",
      "lastName",
      "phone",
    ]);
    expect(JSON.stringify(events())).not.toContain("Alex");
    expect(state.sets[0]).not.toHaveProperty("username");
    expect(state.sets[0]).not.toHaveProperty("email");
  });

  it("saves birthDate from multipart and lists it in changedFields", async () => {
    const res = await patch(sendForm("PATCH", "/api/profile", { birthDate: "1990-01-31" }));
    expect(res.status).toBe(200);
    expect(state.sets).toContainEqual({ birthDate: "1990-01-31" });
    expect(events()[0]).toMatchObject({ action: "account.edited", changedFields: ["birthDate"] });
  });

  it.each(["2999-01-01", "not-a-date"])("rejects birthDate %j with 400 and no writes", async (birthDate) => {
    const res = await patch(sendForm("PATCH", "/api/profile", { birthDate }));
    expect(res.status).toBe(400);
    expect(state.updates).toHaveLength(0);
    expect(events()).toHaveLength(0);
  });

  it("ignores username and email together with a birthDate change", async () => {
    await patch(sendForm("PATCH", "/api/profile", { birthDate: "1990-01-31", username: "x", email: "x@test.dev" }));
    expect(state.sets[0]).toMatchObject({ birthDate: "1990-01-31" });
    expect(state.sets[0]).not.toHaveProperty("username");
    expect(state.sets[0]).not.toHaveProperty("email");
  });

  it("does not write to tripMembers or tripRequests on a gender change", async () => {
    await patch(send("PATCH", "/api/profile", { gender: "male" }));
    const tables = [...state.updates, ...state.deletes, ...state.inserts.map((i) => i.table)];
    expect(tables).not.toContain(tripMembers);
    expect(tables).not.toContain(tripRequests);
  });

  it("rejects invalid profile fields without uploading or writing", async () => {
    const res = await patch(sendForm("PATCH", "/api/profile", { phone: "not a phone" }, jpgFile()));
    expect(res.status).toBe(400);
    expect(storage.upload).not.toHaveBeenCalled();
    expect(state.updates).toHaveLength(0);
    expect(events()).toHaveLength(0);
  });

  it("allows uploading a photo without changing text fields", async () => {
    const res = await patch(sendForm("PATCH", "/api/profile", {}, jpgFile()));
    expect(res.status).toBe(200);
    expect(state.sets).toContainEqual({ image: "https://abc.supabase.co/storage/v1/object/public/profile-photos/new.jpg" });
    expect(events()[0]).toMatchObject({ action: "account.edited", changedFields: ["photo"] });
    expect(storage.remove).toHaveBeenCalledWith(OLD_PHOTO);
  });

  it("does not write when photo validation or upload fails", async () => {
    storage.upload.mockResolvedValue({ ok: false, error: "Photo must be a JPG or PNG image" });
    const res = await patch(sendForm("PATCH", "/api/profile", {}, jpgFile()));
    expect(res.status).toBe(400);
    expect(state.updates).toHaveLength(0);
    expect(events()).toHaveLength(0);
    expect(storage.remove).not.toHaveBeenCalled();
  });

  it("returns 404 and removes the new upload when the session user row is missing", async () => {
    state.result = [];
    const res = await patch(sendForm("PATCH", "/api/profile", {}, jpgFile()));
    expect(res.status).toBe(404);
    expect(state.updates).toHaveLength(0);
    expect(events()).toHaveLength(0);
    expect(storage.remove).toHaveBeenCalledWith("https://abc.supabase.co/storage/v1/object/public/profile-photos/new.jpg");
  });

  it("cleans up the new upload and returns an error when the database update fails", async () => {
    vi.spyOn(db, "transaction").mockRejectedValue(new Error("db down"));
    const res = await patch(sendForm("PATCH", "/api/profile", {}, jpgFile()));
    expect(res.status).toBe(500);
    expect(await res.json()).toMatchObject({ ok: false, error: expect.any(String) });
    expect(storage.remove).toHaveBeenCalledWith("https://abc.supabase.co/storage/v1/object/public/profile-photos/new.jpg");
  });

  it("logs only the error name and code when the update fails, never the message or params", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const failure = new Error("Failed query: update user ... params: +40721000111, Sample City", { cause: { code: "23505" } });
    vi.spyOn(db, "transaction").mockRejectedValue(failure);
    const res = await patch(sendForm("PATCH", "/api/profile", { phone: "+40721000111" }));
    expect(res.status).toBe(500);
    expect(spy).toHaveBeenCalled();
    for (const call of spy.mock.calls) {
      expect(call.some((arg) => arg instanceof Error)).toBe(false);
      const text = JSON.stringify(call);
      expect(text).not.toContain("params");
      expect(text).not.toContain("+40721000111");
    }
    expect(spy.mock.calls.some((c) => JSON.stringify(c).includes("23505"))).toBe(true);
  });

  it("logs only a summary when the new upload throws", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    storage.upload.mockRejectedValue(new Error("upload failed params: +40721000111"));
    await patch(sendForm("PATCH", "/api/profile", {}, jpgFile()));
    expect(spy).toHaveBeenCalled();
    for (const call of spy.mock.calls) {
      expect(call.some((arg) => arg instanceof Error)).toBe(false);
      expect(JSON.stringify(call)).not.toContain("+40721000111");
    }
  });

  it("logs only a summary when the old-photo cleanup fails", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    storage.remove.mockRejectedValue(new Error("cleanup failed params: +40721000111"));
    await patch(sendForm("PATCH", "/api/profile", {}, jpgFile()));
    expect(spy).toHaveBeenCalled();
    for (const call of spy.mock.calls) {
      expect(call.some((arg) => arg instanceof Error)).toBe(false);
      expect(JSON.stringify(call)).not.toContain("+40721000111");
    }
  });

  it("keeps a successful update successful if old-photo cleanup fails", async () => {
    storage.remove.mockRejectedValue(new Error("storage unavailable"));
    const res = await patch(sendForm("PATCH", "/api/profile", {}, jpgFile()));
    expect(res.status).toBe(200);
    expect(state.sets).toContainEqual({ image: "https://abc.supabase.co/storage/v1/object/public/profile-photos/new.jpg" });
  });

  it("rejects unauthenticated and cross-origin updates before uploading", async () => {
    state.session = null;
    expect((await patch(sendForm("PATCH", "/api/profile", {}, jpgFile()))).status).toBe(401);
    state.session = {
      user: { id: "profile-owner", name: "Jamie Traveler", email: "jamie@example.test", role: "user" },
      session: { id: "session-1" },
    };
    const foreign = withOrigin(sendForm("PATCH", "/api/profile", {}, jpgFile()), "https://evil.example");
    expect((await patch(foreign)).status).toBe(403);
    expect(storage.upload).not.toHaveBeenCalled();
    expect(state.updates).toHaveLength(0);
  });
});

describe("PATCH /api/profile bio and travel styles", () => {
  const profileInserts = () =>
    state.inserts.filter((i) => i.table === travelerProfiles).map((i) => i.values as Record<string, unknown>);
  const multipart = (entries: [string, string][]) => {
    const form = new FormData();
    for (const [k, v] of entries) form.append(k, v);
    return new Request("http://app.test/api/profile", {
      method: "PATCH",
      headers: { cookie: "better-auth.session_token=x" },
      body: form,
    });
  };

  it("stores a bio-only JSON patch in traveler_profiles, never in user, with one event naming the field", async () => {
    const res = await patch(send("PATCH", "/api/profile", { bio: "Love hiking" }));
    expect(res.status).toBe(200);
    expect(profileInserts()).toHaveLength(1);
    expect(profileInserts()[0]).toMatchObject({ userId: "profile-owner", bio: "Love hiking" });
    expect(state.sets.some((s) => "bio" in (s as object) || "travelStyles" in (s as object))).toBe(false);
    expect(events()).toHaveLength(1);
    expect(events()[0]).toMatchObject({ action: "account.edited", changedFields: ["bio"] });
    expect(JSON.stringify(events())).not.toContain("Love hiking");
  });

  it("a bio-only save updates only the bio on conflict, leaving the stored styles alone", async () => {
    const res = await patch(send("PATCH", "/api/profile", { bio: "Love hiking" }));
    expect(res.status).toBe(200);
    expect(state.conflictSets).toHaveLength(1);
    const set = state.conflictSets[0] as Record<string, unknown>;
    expect(set).toMatchObject({ bio: "Love hiking" });
    expect(set).not.toHaveProperty("travelStyles");
  });

  it("a styles-only save updates only the styles on conflict, leaving the stored bio alone", async () => {
    const res = await patch(send("PATCH", "/api/profile", { travelStyles: ["foodie"] }));
    expect(res.status).toBe(200);
    expect(state.conflictSets).toHaveLength(1);
    const set = state.conflictSets[0] as Record<string, unknown>;
    expect(set).toMatchObject({ travelStyles: ["foodie"] });
    expect(set).not.toHaveProperty("bio");
  });

  it("stores repeated multipart travelStyles values", async () => {
    const res = await patch(multipart([["travelStyles", "foodie"], ["travelStyles", "nature"]]));
    expect(res.status).toBe(200);
    expect(profileInserts()[0]).toMatchObject({ travelStyles: expect.arrayContaining(["foodie", "nature"]) });
    expect(profileInserts()[0].travelStyles).toHaveLength(2);
    expect(events()[0]).toMatchObject({ changedFields: ["travelStyles"] });
  });

  it("de-duplicates styles", async () => {
    await patch(send("PATCH", "/api/profile", { travelStyles: ["nature", "nature", "foodie"] }));
    expect(profileInserts()[0].travelStyles).toEqual(["foodie", "nature"]);
  });

  it("clears the list with a single empty travelStyles field", async () => {
    const res = await patch(multipart([["travelStyles", ""]]));
    expect(res.status).toBe(200);
    expect(profileInserts()[0]).toMatchObject({ travelStyles: [] });
  });

  it("stores an empty bio as null", async () => {
    const res = await patch(multipart([["bio", ""]]));
    expect(res.status).toBe(200);
    expect(profileInserts()[0]).toMatchObject({ bio: null });
  });

  it("refuses a 501-character bio with 400 and writes nothing", async () => {
    const res = await patch(send("PATCH", "/api/profile", { bio: "a".repeat(501) }));
    expect(res.status).toBe(400);
    expect(profileInserts()).toHaveLength(0);
    expect(state.updates).toHaveLength(0);
    expect(events()).toHaveLength(0);
  });

  it("refuses an unknown style with 400 and writes nothing", async () => {
    const res = await patch(multipart([["travelStyles", "pirate"]]));
    expect(res.status).toBe(400);
    expect(profileInserts()).toHaveLength(0);
    expect(events()).toHaveLength(0);
  });

  it("records one account.edited event for bio plus a user field, without the bio text", async () => {
    const res = await patch(sendForm("PATCH", "/api/profile", { bio: "Secret bio text", firstName: "Alex" }));
    expect(res.status).toBe(200);
    expect(events()).toHaveLength(1);
    expect([...(events()[0].changedFields as string[])].sort()).toEqual(["bio", "firstName"]);
    expect(JSON.stringify(events())).not.toContain("Secret bio text");
    expect(state.sets).toContainEqual(expect.objectContaining({ firstName: "Alex" }));
    expect(state.sets.some((s) => "bio" in (s as object))).toBe(false);
  });

  it("still refuses a cross-origin bio update", async () => {
    const res = await patch(withOrigin(send("PATCH", "/api/profile", { bio: "hi" }), "https://evil.example"));
    expect(res.status).toBe(403);
    expect(profileInserts()).toHaveLength(0);
  });
});

describe("PATCH /api/profile with an ID verification", () => {
  // The fake db answers every select with state.result: the profile row plus the stored MRZ name and image path.
  const verified = (over: object = {}) => row({ mrzSurname: "TRAVELER", mrzGivenNames: "JAMIE", imagePath: "id-old.jpg", ...over });
  const rename = (firstName: string, lastName: string) => patch(sendForm("PATCH", "/api/profile", { firstName, lastName }));

  beforeEach(() => {
    storage.removeId.mockClear();
    storage.clear.mockClear();
    state.result = [verified()];
  });

  it("clears the verification, deletes the image, audits id_cleared and warns when the name no longer matches", async () => {
    const res = await rename("Ion", "Ionescu");
    expect(res.status).toBe(200);
    expect((await res.json()).verificationCleared).toBe(true);
    expect(storage.clear).toHaveBeenCalledTimes(1);
    expect(storage.removeId).toHaveBeenCalledWith("id-old.jpg");
    expect(events().some((e) => e.action === "account.id_cleared")).toBe(true);
    expect(JSON.stringify(events())).not.toContain("TRAVELER");
  });

  it.each([
    ["a typo fix", "Jamie", "Travelor"],
    ["swapped order", "Traveler", "Jamie"],
    ["a case change", "JAMIE", "traveler"],
  ])("keeps the verification on %s", async (_n, first, last) => {
    const res = await rename(first, last);
    expect(res.status).toBe(200);
    expect((await res.json()).verificationCleared).toBeUndefined();
    expect(storage.clear).not.toHaveBeenCalled();
    expect(storage.removeId).not.toHaveBeenCalled();
    expect(events().some((e) => e.action === "account.id_cleared")).toBe(false);
  });

  it("does nothing about verification for a user without a document", async () => {
    state.result = [row()];
    const res = await rename("Ion", "Ionescu");
    expect(res.status).toBe(200);
    expect((await res.json()).verificationCleared).toBeUndefined();
    expect(storage.clear).not.toHaveBeenCalled();
  });

  it("does not touch verification when the name is not part of the update", async () => {
    await patch(sendForm("PATCH", "/api/profile", { address: "Cluj" }));
    expect(storage.clear).not.toHaveBeenCalled();
  });
});

describe("PATCH /api/profile 18+ rule (checked only when the date changes)", () => {
  // Boundaries come from birthDateBounds (leap-day safe): 18 = youngest allowed, 17 = one day too young,
  // 120 = oldest allowed, 121 = one day too old; dayOffset shifts further.
  const ymd = (yearsAgo: number, dayOffset = 0) => {
    const { min, max } = birthDateBounds();
    const shift = (d: string, n: number) => new Date(Date.parse(d) + n * 86_400_000).toISOString().slice(0, 10);
    return yearsAgo <= 18 ? shift(max, dayOffset + (yearsAgo < 18 ? 1 : 0)) : shift(min, dayOffset - (yearsAgo > 120 ? 1 : 0));
  };

  it("refuses a changed under-18 date with 400, no write, no event, and removes the uploaded photo", async () => {
    const res = await patch(sendForm("PATCH", "/api/profile", { birthDate: ymd(18, 1) }, jpgFile()));
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ ok: false, error: "You must be at least 18 years old" });
    expect(state.updates).toHaveLength(0);
    expect(events()).toHaveLength(0);
    expect(storage.remove).toHaveBeenCalledWith("https://abc.supabase.co/storage/v1/object/public/profile-photos/new.jpg");
  });

  it("refuses a changed over-120 date with 400 and no write", async () => {
    const res = await patch(sendForm("PATCH", "/api/profile", { birthDate: ymd(121) }));
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ ok: false, error: "Birth date is not valid" });
    expect(state.updates).toHaveLength(0);
    expect(events()).toHaveLength(0);
  });

  it("accepts a changed date of exactly 18 today", async () => {
    expect((await patch(sendForm("PATCH", "/api/profile", { birthDate: ymd(18) }))).status).toBe(200);
  });

  it("saves another field when the stored under-18 date is sent unchanged", async () => {
    const young = ymd(17);
    state.result = [row({ birthDate: young })];
    const res = await patch(sendForm("PATCH", "/api/profile", { birthDate: young, phone: "+40721000111" }));
    expect(res.status).toBe(200);
    expect(state.updates.length).toBeGreaterThan(0);
  });

  it("saves when birthDate is omitted and the stored date is under 18", async () => {
    state.result = [row({ birthDate: ymd(17) })];
    expect((await patch(sendForm("PATCH", "/api/profile", { phone: "+40721000111" }))).status).toBe(200);
  });
});
