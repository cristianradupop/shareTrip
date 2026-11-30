import { APIError } from "better-auth/api";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { auditEvents } from "@/db/schema";
import { jpgFile, reset, signUpEmail, state } from "../helpers";

// Handler-level: identity-check, the data layer and storage are mocked; the order of the steps is what is tested.
const m = vi.hoisted(() => ({
  limit: vi.fn(async () => ({ allowed: true })),
  check: vi.fn(),
  findByHash: vi.fn(async (_h: string): Promise<{ userId: string } | null> => null),
  upsert: vi.fn(async (..._a: unknown[]) => undefined),
  uploadPhoto: vi.fn(async (_f: File) => ({ ok: true as const, url: "https://abc.supabase.co/storage/v1/object/public/profile-photos/p.jpg" })),
  deletePhoto: vi.fn(async (_u: string) => undefined),
  uploadId: vi.fn(async (..._a: unknown[]): Promise<{ ok: true; path: string } | { ok: false; error: string }> => ({ ok: true, path: "id-1.jpg" })),
  deleteId: vi.fn(async (_p: string) => undefined),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/db/client", async () => (await import("../helpers")).dbModule());
vi.mock("@/lib/auth", async () => (await import("../helpers")).authModule());
vi.mock("@/lib/signup-limit", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/signup-limit")>()),
  consumeSignupAttempt: m.limit,
}));
vi.mock("@/lib/identity-check", () => ({ checkIdDocument: m.check }));
vi.mock("@/data/identity", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/data/identity")>()),
  findByHash: m.findByHash,
  upsertVerification: m.upsert,
}));
vi.mock("@/lib/storage", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/storage")>()),
  uploadProfilePhoto: m.uploadPhoto,
  deleteProfilePhoto: m.deletePhoto,
  uploadIdDocument: m.uploadId,
  deleteIdDocument: m.deleteId,
}));

const signup = await import("../../app/api/signup/route");

const DOC = { docType: "passport", mrzFormat: "TD3", issuingCountry: "ROU", documentNumber: "AB1234567", expiresOn: "2031-12-31", surname: "POPESCU", givenNames: "MARIA" };
const okCheck = { ok: true, doc: DOC, bytes: new Uint8Array([0xff, 0xd8, 0xff]), ext: "jpg" };
const events = () => state.inserts.filter((i) => i.table === auditEvents).map((i) => i.values as Record<string, unknown>);

function form(withDocument = true) {
  const f = new FormData();
  for (const [k, v] of Object.entries({
    username: "maria.p", password: "Strong-Pass-123", firstName: "Maria", lastName: "Popescu", email: "maria@test.dev",
    phone: "+40721000111", address: "Cluj", birthDate: "1995-04-12", gender: "female",
  })) f.set(k, v);
  f.set("photo", jpgFile());
  if (withDocument) f.set("document", jpgFile(2048));
  return f;
}
const post = (f: FormData) =>
  (signup.POST as (r: Request) => Promise<Response>)(new Request("http://app.test/api/signup", { method: "POST", body: f }));

beforeEach(() => {
  vi.stubEnv("IDENTITY_HASH_SECRET", "test-secret");
  reset();
  for (const fn of Object.values(m)) fn.mockClear();
  m.limit.mockResolvedValue({ allowed: true });
  m.check.mockReset().mockResolvedValue(okCheck);
  m.findByHash.mockResolvedValue(null);
  m.upsert.mockResolvedValue(undefined);
  m.uploadId.mockResolvedValue({ ok: true, path: "id-1.jpg" });
  signUpEmail.mockResolvedValue({ token: "t", user: { id: "new-user" } } as never);
});

describe("POST /api/signup without a document", () => {
  it("creates the account as today and touches nothing about verification", async () => {
    const res = await post(form(false));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(m.check).not.toHaveBeenCalled();
    expect(m.uploadId).not.toHaveBeenCalled();
    expect(m.upsert).not.toHaveBeenCalled();
  });

  it("treats an empty document field as no document", async () => {
    const f = form(false);
    f.set("document", new File([], "", { type: "application/octet-stream" }));
    const res = await post(f);
    expect(res.status).toBe(200);
    expect(m.check).not.toHaveBeenCalled();
  });
});

describe("POST /api/signup with a valid document", () => {
  it("creates the account verified and audits account.id_verified without document data", async () => {
    const res = await post(form());
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true });
    expect(m.check).toHaveBeenCalledTimes(1);
    expect(m.check.mock.calls[0][1]).toMatchObject({ firstName: "Maria", lastName: "Popescu" });
    expect(m.uploadId).toHaveBeenCalledTimes(1);
    expect(signUpEmail).toHaveBeenCalledTimes(1);
    expect(m.upsert).toHaveBeenCalledTimes(1);
    expect(events().some((e) => e.action === "account.id_verified")).toBe(true);
    const text = JSON.stringify(events());
    expect(text).not.toContain("AB1234567");
    expect(text).not.toContain("id-1.jpg");
  });

  it("stores only a hash of the number, never the number", async () => {
    await post(form());
    const stored = JSON.stringify(m.upsert.mock.calls);
    expect(stored).not.toContain("AB1234567");
    expect(m.findByHash).toHaveBeenCalledWith(expect.stringMatching(/^[0-9a-f]{64}$/));
  });

  it("checks the document before the photo upload and before sign-up", async () => {
    const order: string[] = [];
    m.check.mockImplementation(async () => (order.push("check"), okCheck));
    m.uploadPhoto.mockImplementation(async () => (order.push("photo"), { ok: true as const, url: "u" }));
    m.uploadId.mockImplementation(async () => (order.push("id"), { ok: true as const, path: "id-1.jpg" }));
    signUpEmail.mockImplementation((async () => (order.push("signup"), { token: "t", user: { id: "new-user" } })) as never);
    await post(form());
    expect(order).toEqual(["check", "photo", "id", "signup"]);
  });
});

describe("POST /api/signup with a document that fails", () => {
  // A failed document no longer blocks sign-up: the account is created unverified and the code is reported.
  const expectUnverifiedAccount = async (res: Response, code: string) => {
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, idError: code });
    expect(signUpEmail).toHaveBeenCalledTimes(1);
    expect(m.uploadPhoto).toHaveBeenCalledTimes(1);
    expect(m.deletePhoto).not.toHaveBeenCalled();
    expect(m.uploadId).not.toHaveBeenCalled();
    expect(m.upsert).not.toHaveBeenCalled();
    expect(events().some((e) => e.action === "account.id_verified")).toBe(false);
  };

  it.each(["expired", "unreadable", "name_mismatch", "unsupported"] as const)("%s -> 200 with idError, account created unverified", async (code) => {
    m.check.mockResolvedValue({ ok: false, code });
    await expectUnverifiedAccount(await post(form()), code);
  });

  it("a document number already used (hash pre-check) -> 200 with idError already_used, unverified", async () => {
    m.findByHash.mockResolvedValue({ userId: "someone-else" });
    await expectUnverifiedAccount(await post(form()), "already_used");
  });

  it("never returns the document number or the stored image path", async () => {
    m.findByHash.mockResolvedValue({ userId: "someone-else" });
    const text = JSON.stringify(await (await post(form())).json());
    expect(text).not.toContain("AB1234567");
    expect(text).not.toContain("id-1.jpg");
  });
});

describe("POST /api/signup cleanup", () => {
  it("deletes the private image and the photo when sign-up fails", async () => {
    signUpEmail.mockRejectedValue(new APIError("BAD_REQUEST", { message: "User already exists" }));
    const res = await post(form());
    expect(res.status).toBe(409);
    expect(m.deleteId).toHaveBeenCalledWith("id-1.jpg");
    expect(m.deletePhoto).toHaveBeenCalledTimes(1);
  });

  it("still creates the account unverified, keeping the photo, when the private image upload fails", async () => {
    m.uploadId.mockResolvedValue({ ok: false, error: "Could not upload" });
    const res = await post(form());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, idError: "unreadable" });
    expect(signUpEmail).toHaveBeenCalledTimes(1);
    expect(m.deletePhoto).not.toHaveBeenCalled();
    expect(m.upsert).not.toHaveBeenCalled();
    expect(events().some((e) => e.action === "account.id_verified")).toBe(false);
  });

  it("still creates the account unverified when the hash cannot be computed (secret missing)", async () => {
    vi.stubEnv("IDENTITY_HASH_SECRET", "");
    const res = await post(form());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, idError: "unreadable" });
    expect(signUpEmail).toHaveBeenCalledTimes(1);
    expect(m.upsert).not.toHaveBeenCalled();
  });

  it("still creates the account unverified when the hash lookup rejects", async () => {
    m.findByHash.mockRejectedValue(new Error("db down"));
    const res = await post(form());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, idError: "unreadable" });
    expect(signUpEmail).toHaveBeenCalledTimes(1);
    expect(m.upsert).not.toHaveBeenCalled();
    expect(m.deletePhoto).not.toHaveBeenCalled();
  });

  it("keeps the account unverified and deletes the image when the unique insert loses a race", async () => {
    m.upsert.mockRejectedValue(Object.assign(new Error("duplicate key"), { code: "23505" }));
    const res = await post(form());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, idError: "already_used" });
    expect(m.deleteId).toHaveBeenCalledWith("id-1.jpg");
    expect(events().some((e) => e.action === "account.id_verified")).toBe(false);
  });
});
