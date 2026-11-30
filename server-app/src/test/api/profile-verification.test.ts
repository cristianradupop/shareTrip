import { beforeEach, describe, expect, it, vi } from "vitest";
import { auditEvents } from "@/db/schema";
import { ID_CHECK_MESSAGES } from "@/shared/identity";
import { get, jpgFile, reset, send, state, userSession } from "../helpers";

const m = vi.hoisted(() => ({
  check: vi.fn(),
  findByHash: vi.fn(async (_h: string): Promise<{ userId: string } | null> => null),
  upsert: vi.fn(async (..._a: unknown[]) => undefined),
  remove: vi.fn(async (..._a: unknown[]) => undefined),
  uploadId: vi.fn(async (..._a: unknown[]): Promise<{ ok: true; path: string } | { ok: false; error: string }> => ({ ok: true, path: "new.jpg" })),
  deleteId: vi.fn(async (_p: string) => undefined),
  sign: vi.fn(async (_p: string): Promise<string | null> => "https://abc.supabase.co/signed?token=t"),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/db/client", async () => (await import("../helpers")).dbModule());
vi.mock("@/lib/auth", async () => (await import("../helpers")).authModule());
vi.mock("@/lib/identity-check", () => ({ checkIdDocument: m.check }));
vi.mock("@/data/identity", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/data/identity")>()),
  findByHash: m.findByHash,
  upsertVerification: m.upsert,
  deleteVerification: m.remove,
}));
vi.mock("@/lib/storage", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/storage")>()),
  uploadIdDocument: m.uploadId,
  deleteIdDocument: m.deleteId,
  signIdDocumentUrl: m.sign,
}));

const route = await import("../../app/api/profile/verification/route");
const imageRoute = await import("../../app/api/profile/verification/image/route");
type Handler = (req: Request) => Promise<Response>;
const GET = route.GET as Handler;
const POST = route.POST as Handler;
const DELETE = route.DELETE as Handler;
const GET_IMAGE = imageRoute.GET as Handler;

const DOC = { docType: "passport", mrzFormat: "TD3", issuingCountry: "ROU", documentNumber: "AB1234567", expiresOn: "2031-12-31", surname: "POPESCU", givenNames: "MARIA" };
const okCheck = { ok: true, doc: DOC, bytes: new Uint8Array([0xff, 0xd8, 0xff]), ext: "jpg" };
// The fake db answers every select with state.result: a superset of the user and the verification columns.
const account = { id: "u1", firstName: "Maria", lastName: "Popescu", name: "Maria Popescu" };
const existing = { ...account, userId: "u1", docType: "id_card", issuingCountry: "ROU", expiresOn: "2999-12-31", verifiedAt: new Date("2026-11-01T00:00:00Z"), imagePath: "old.jpg" };
const events = () => state.inserts.filter((i) => i.table === auditEvents).map((i) => i.values as Record<string, unknown>);

const upload = (file: File | null = jpgFile(2048), headers: Record<string, string> = {}) => {
  const f = new FormData();
  if (file) f.set("document", file);
  return new Request("http://app.test/api/profile/verification", { method: "POST", headers: { cookie: "better-auth.session_token=x", ...headers }, body: f });
};

beforeEach(() => {
  vi.stubEnv("IDENTITY_HASH_SECRET", "test-secret");
  reset();
  for (const fn of Object.values(m)) fn.mockClear();
  state.session = userSession("u1");
  state.result = [account];
  m.check.mockReset().mockResolvedValue(okCheck);
  m.findByHash.mockResolvedValue(null);
  m.upsert.mockResolvedValue(undefined);
  m.uploadId.mockResolvedValue({ ok: true, path: "new.jpg" });
  m.sign.mockResolvedValue("https://abc.supabase.co/signed?token=t");
});

describe("GET /api/profile/verification", () => {
  it("is 401 without a session", async () => {
    state.session = null;
    expect((await GET(get("/api/profile/verification"))).status).toBe(401);
  });

  it("answers { verification: null } when the user has no document", async () => {
    state.result = [];
    expect(await (await GET(get("/api/profile/verification"))).json()).toEqual({ verification: null });
  });

  it("answers the view, verified while the expiry is in the future, and no image path or hash", async () => {
    state.result = [{ ...existing, docHash: "h" }];
    const body = await (await GET(get("/api/profile/verification"))).json();
    expect(body.verification).toMatchObject({ verified: true, docType: "id_card", issuingCountry: "ROU", expiresOn: "2999-12-31" });
    expect(typeof body.verification.verifiedAt).toBe("string");
    expect(JSON.stringify(body)).not.toContain("old.jpg");
    expect(JSON.stringify(body)).not.toContain('"h"');
  });

  it("shows verified:false once the expiry has passed", async () => {
    state.result = [{ ...existing, expiresOn: "2000-01-01" }];
    expect((await (await GET(get("/api/profile/verification"))).json()).verification.verified).toBe(false);
  });
});

describe("GET /api/profile/verification/image", () => {
  it("is 401 without a session and signs nothing", async () => {
    state.session = null;
    expect((await GET_IMAGE(get("/api/profile/verification/image"))).status).toBe(401);
    expect(m.sign).not.toHaveBeenCalled();
  });

  it("gives the owner a short-lived signed url, never cached", async () => {
    state.result = [existing];
    const res = await GET_IMAGE(get("/api/profile/verification/image"));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ url: "https://abc.supabase.co/signed?token=t" });
    expect(res.headers.get("Cache-Control")).toContain("no-store");
    expect(m.sign).toHaveBeenCalledWith("old.jpg");
  });

  it("ignores any user id in the query: it only reads the session user's document", async () => {
    state.result = [existing];
    await GET_IMAGE(get("/api/profile/verification/image?userId=someone-else&path=x.jpg"));
    expect(m.sign).toHaveBeenCalledWith("old.jpg");
  });

  it("is 404 for a user without a document", async () => {
    state.result = [];
    expect((await GET_IMAGE(get("/api/profile/verification/image"))).status).toBe(404);
    expect(m.sign).not.toHaveBeenCalled();
  });
});

describe("POST /api/profile/verification", () => {
  it("is 401 without a session, before reading the body", async () => {
    state.session = null;
    expect((await POST(upload())).status).toBe(401);
    expect(m.check).not.toHaveBeenCalled();
  });

  it("is 403 for a foreign Origin", async () => {
    expect((await POST(upload(jpgFile(), { origin: "https://evil.test" }))).status).toBe(403);
    expect(m.check).not.toHaveBeenCalled();
  });

  it("is 415 for a JSON body", async () => {
    expect((await POST(send("POST", "/api/profile/verification", { document: "x" }))).status).toBe(415);
    expect(m.check).not.toHaveBeenCalled();
  });

  it("is 400 when the document field is missing", async () => {
    expect((await POST(upload(null))).status).toBe(400);
    expect(m.check).not.toHaveBeenCalled();
  });

  it("verifies a first document: upsert, id_verified audit, no old image to delete", async () => {
    const res = await POST(upload());
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, verification: { verified: true, docType: "passport", issuingCountry: "ROU", expiresOn: "2031-12-31" } });
    expect(m.upsert).toHaveBeenCalledTimes(1);
    expect(events().some((e) => e.action === "account.id_verified")).toBe(true);
    expect(JSON.stringify(events())).not.toContain("AB1234567");
    expect(m.deleteId).not.toHaveBeenCalled();
  });

  it("replaces an existing document: id_replaced audit and the old image is deleted after the commit", async () => {
    state.result = [existing];
    const res = await POST(upload());
    expect(res.status).toBe(200);
    expect(events().some((e) => e.action === "account.id_replaced")).toBe(true);
    expect(m.deleteId).toHaveBeenCalledWith("old.jpg");
    expect(m.deleteId).not.toHaveBeenCalledWith("new.jpg");
  });

  it.each(["expired", "unreadable", "name_mismatch", "unsupported"] as const)("%s -> 422 and the old document stays", async (code) => {
    state.result = [existing];
    m.check.mockResolvedValue({ ok: false, code });
    const res = await POST(upload());
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ ok: false, error: ID_CHECK_MESSAGES[code], idError: code });
    expect(m.uploadId).not.toHaveBeenCalled();
    expect(m.upsert).not.toHaveBeenCalled();
    expect(m.deleteId).not.toHaveBeenCalled();
  });

  it("rejects a number used by another account", async () => {
    m.findByHash.mockResolvedValue({ userId: "someone-else" });
    const res = await POST(upload());
    expect(res.status).toBe(422);
    expect(await res.json()).toMatchObject({ idError: "already_used", error: ID_CHECK_MESSAGES.already_used });
    expect(m.upsert).not.toHaveBeenCalled();
  });

  it("accepts the user's own number again (re-upload of the same document)", async () => {
    state.result = [existing];
    m.findByHash.mockResolvedValue({ userId: "u1" });
    expect((await POST(upload())).status).toBe(200);
  });

  it("keeps the old document and deletes the new image when the write fails", async () => {
    state.result = [existing];
    m.upsert.mockRejectedValue(new Error("db down"));
    const res = await POST(upload());
    expect(res.ok).toBe(false);
    expect(m.deleteId).toHaveBeenCalledWith("new.jpg");
    expect(m.deleteId).not.toHaveBeenCalledWith("old.jpg");
  });

  it("a unique violation on the hash (race) -> 422 already_used, new image deleted, old verification kept", async () => {
    state.result = [existing];
    m.upsert.mockRejectedValue(Object.assign(new Error("duplicate key"), { code: "23505" }));
    const res = await POST(upload());
    expect(res.status).toBe(422);
    expect(await res.json()).toEqual({ ok: false, error: ID_CHECK_MESSAGES.already_used, idError: "already_used" });
    expect(m.deleteId).toHaveBeenCalledWith("new.jpg");
    expect(m.deleteId).not.toHaveBeenCalledWith("old.jpg");
    expect(m.remove).not.toHaveBeenCalled();
  });

  it("does not leak the document number or OCR text in an error", async () => {
    m.check.mockResolvedValue({ ok: false, code: "unreadable" });
    expect(JSON.stringify(await (await POST(upload())).json())).not.toContain("AB1234567");
  });
});

describe("DELETE /api/profile/verification", () => {
  const del = (headers: Record<string, string> = {}) =>
    new Request("http://app.test/api/profile/verification", { method: "DELETE", headers: { cookie: "better-auth.session_token=x", ...headers } });

  it("is 401 without a session", async () => {
    state.session = null;
    expect((await DELETE(del())).status).toBe(401);
    expect(m.remove).not.toHaveBeenCalled();
  });

  it("is 403 for a foreign Origin", async () => {
    expect((await DELETE(del({ origin: "https://evil.test" }))).status).toBe(403);
    expect(m.remove).not.toHaveBeenCalled();
  });

  it("removes the verification, audits id_removed and deletes the image", async () => {
    state.result = [existing];
    const res = await DELETE(del());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(m.remove).toHaveBeenCalledTimes(1);
    expect(events().some((e) => e.action === "account.id_removed")).toBe(true);
    expect(m.deleteId).toHaveBeenCalledWith("old.jpg");
  });
});
