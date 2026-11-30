import { beforeEach, describe, expect, it, vi } from "vitest";
import { td1, td2, td3 } from "../test/mrz-fixtures";
import { jpgFile, pngFile } from "../test/helpers";

// Assumed seam: "@/lib/ocr" exports recognizeMrz(bytes: Uint8Array): Promise<string> (the raw text of the MRZ band).
// It may also reject (timeout or engine failure): that must come out as "unreadable".
const ocr = vi.hoisted(() => ({ recognizeMrz: vi.fn(async (_b: Uint8Array): Promise<string> => "") }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/ocr", () => ({ recognizeMrz: ocr.recognizeMrz }));

const { checkIdDocument } = await import("./identity-check");

const TODAY = "2026-11-30";
const NAMES = { firstName: "Maria", lastName: "Popescu" };
const check = (file: File = jpgFile(), names = NAMES) => checkIdDocument(file, names, TODAY);

beforeEach(() => {
  ocr.recognizeMrz.mockReset().mockResolvedValue(td3());
});

describe("checkIdDocument", () => {
  it("accepts a valid passport and returns the document, bytes and extension", async () => {
    const res = await check();
    expect(res).toMatchObject({ ok: true, ext: "jpg", doc: { docType: "passport", issuingCountry: "ROU", expiresOn: "2031-12-31" } });
    if (res.ok) expect(res.bytes).toBeInstanceOf(Uint8Array);
  });

  it("accepts a PNG", async () => {
    expect(await check(pngFile())).toMatchObject({ ok: true, ext: "png" });
  });

  it("accepts a foreign passport", async () => {
    ocr.recognizeMrz.mockResolvedValue(td3({ country: "GBR" }));
    expect(await check()).toMatchObject({ ok: true, doc: { issuingCountry: "GBR" } });
  });

  it("accepts a Romanian CI (TD2) and CEI (TD1)", async () => {
    ocr.recognizeMrz.mockResolvedValue(td2());
    expect(await check()).toMatchObject({ ok: true, doc: { docType: "id_card" } });
    ocr.recognizeMrz.mockResolvedValue(td1());
    expect(await check()).toMatchObject({ ok: true, doc: { docType: "id_card" } });
  });

  it("is expired when the expiry date is before today", async () => {
    ocr.recognizeMrz.mockResolvedValue(td3({ expiry: "251231" }));
    expect(await check()).toEqual({ ok: false, code: "expired" });
  });

  it("is valid on the expiry day itself", async () => {
    ocr.recognizeMrz.mockResolvedValue(td3({ expiry: "261130" }));
    expect(await check()).toMatchObject({ ok: true });
  });

  it("is name_mismatch for another person", async () => {
    expect(await check(jpgFile(), { firstName: "Ion", lastName: "Ionescu" })).toEqual({ ok: false, code: "name_mismatch" });
  });

  it("is unreadable when the OCR text has no valid MRZ", async () => {
    ocr.recognizeMrz.mockResolvedValue("garbage\ntext");
    expect(await check()).toEqual({ ok: false, code: "unreadable" });
  });

  it("is unreadable when a check digit fails", async () => {
    const [l1, l2] = td3().split("\n");
    ocr.recognizeMrz.mockResolvedValue(`${l1}\n${l2.slice(0, 27)}${(Number(l2[27]) + 1) % 10}${l2.slice(28)}`);
    expect(await check()).toEqual({ ok: false, code: "unreadable" });
  });

  it("is unreadable when the OCR rejects (timeout)", async () => {
    ocr.recognizeMrz.mockRejectedValue(new Error("timeout"));
    expect(await check()).toEqual({ ok: false, code: "unreadable" });
  });

  it("is unreadable for a file that is not a JPG or PNG, without running OCR", async () => {
    const res = await check(new File([new Uint8Array([1, 2, 3, 4])], "x.gif", { type: "image/gif" }));
    expect(res).toEqual({ ok: false, code: "unreadable" });
    expect(ocr.recognizeMrz).not.toHaveBeenCalled();
  });

  it("is unreadable for an empty file", async () => {
    expect(await check(new File([], "e.jpg", { type: "image/jpeg" }))).toEqual({ ok: false, code: "unreadable" });
  });

  it("is unsupported for a non-Romanian ID card", async () => {
    ocr.recognizeMrz.mockResolvedValue(td2({ country: "FRA" }));
    expect(await check()).toEqual({ ok: false, code: "unsupported" });
    ocr.recognizeMrz.mockResolvedValue(td1({ country: "DEU" }));
    expect(await check()).toEqual({ ok: false, code: "unsupported" });
  });

  it("never puts OCR text or the document number in a failure", async () => {
    ocr.recognizeMrz.mockResolvedValue(td3({ expiry: "251231" }));
    expect(JSON.stringify(await check())).not.toContain("123456789");
  });
});
