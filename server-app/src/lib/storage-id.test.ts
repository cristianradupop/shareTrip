import { beforeEach, describe, expect, it, vi } from "vitest";
import { jpgFile } from "../test/helpers";

const sb = vi.hoisted(() => ({
  buckets: [] as string[],
  upload: vi.fn(async (_path: string, _bytes: Uint8Array, _opts?: unknown) => ({ error: null as unknown })),
  remove: vi.fn(async (_paths: string[]) => ({ error: null as unknown })),
  sign: vi.fn(async (_path: string, _secs: number) => ({ data: { signedUrl: "https://abc.supabase.co/signed?token=t" }, error: null as unknown })),
}));

vi.mock("server-only", () => ({}));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    storage: {
      from: (bucket: string) => {
        sb.buckets.push(bucket);
        return { upload: sb.upload, remove: sb.remove, createSignedUrl: sb.sign };
      },
    },
  }),
}));

const storage = await import("./storage");

// Assumed: uploadIdDocument(bytes: Uint8Array, ext: "jpg"|"png") -> { ok: true, path } | { ok: false, error };
// deleteIdDocument(path) is best effort and refuses paths outside "<uuid>.<ext>" and "seed/..."; signIdDocumentUrl(path) -> string | null.
beforeEach(() => {
  sb.buckets.length = 0;
  sb.upload.mockClear();
  sb.remove.mockClear();
  sb.sign.mockClear();
  vi.stubEnv("SUPABASE_URL", "https://abc.supabase.co");
  vi.stubEnv("SUPABASE_SECRET_KEY", "secret");
  vi.stubEnv("SUPABASE_ID_BUCKET", "");
});

describe("detectImageType", () => {
  it("is exported and reads the signature", () => {
    expect(storage.detectImageType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("jpg");
    expect(storage.detectImageType(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBe("png");
    expect(storage.detectImageType(new Uint8Array([1, 2, 3, 4]))).toBeNull();
  });
});

describe("uploadIdDocument", () => {
  it("uploads to the private id-documents bucket under a generated name", async () => {
    const bytes = new Uint8Array(await jpgFile().arrayBuffer());
    const res = await storage.uploadIdDocument(bytes, "jpg");
    expect(res).toMatchObject({ ok: true });
    if (res.ok) expect(res.path).toMatch(/^[0-9a-f-]{36}\.jpg$/);
    expect(sb.buckets).toContain("id-documents");
    expect(sb.upload.mock.calls[0][0]).toMatch(/^[0-9a-f-]{36}\.jpg$/);
  });

  it("returns ok:false when the upload fails", async () => {
    sb.upload.mockResolvedValueOnce({ error: { message: "boom" } });
    expect(await storage.uploadIdDocument(new Uint8Array([0xff, 0xd8, 0xff]), "jpg")).toMatchObject({ ok: false });
  });
});

describe("deleteIdDocument path guard", () => {
  it.each(["trips/a.jpg", "../x.jpg", "profile.jpg", "seed/../a.png", "", "/abc.jpg"])("refuses %j", async (p) => {
    await storage.deleteIdDocument(p);
    expect(sb.remove).not.toHaveBeenCalled();
  });

  it.each(["3f2b8c1e-5d4a-4e6f-9a7b-0c1d2e3f4a5b.jpg", "3f2b8c1e-5d4a-4e6f-9a7b-0c1d2e3f4a5b.png", "seed/user-1.png"])("removes %s from the private bucket", async (p) => {
    await storage.deleteIdDocument(p);
    expect(sb.buckets).toContain("id-documents");
    expect(sb.remove).toHaveBeenCalledWith([p]);
  });

  it("does not throw when the storage call fails", async () => {
    sb.remove.mockRejectedValueOnce(new Error("down"));
    await expect(storage.deleteIdDocument("seed/user-1.png")).resolves.toBeUndefined();
  });
});

describe("signIdDocumentUrl", () => {
  it("asks for a 60 second signed url in the private bucket", async () => {
    const url = await storage.signIdDocumentUrl("seed/user-1.png");
    expect(url).toBe("https://abc.supabase.co/signed?token=t");
    expect(sb.sign).toHaveBeenCalledWith("seed/user-1.png", 60);
    expect(sb.buckets).toContain("id-documents");
  });
});
