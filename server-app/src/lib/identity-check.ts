import "server-only";
import { recognizeMrz } from "@/lib/ocr";
import { parseMrz, type MrzResult } from "@/lib/mrz";
import { nameMatches } from "@/lib/name-match";
import { detectImageType } from "@/lib/storage";
import { PHOTO_MAX_BYTES } from "@/lib/validators";
import { errorSummary } from "@/lib/safe-error";
import type { IdCheckCode } from "@/shared/identity";

export type CheckedDocument = Omit<MrzResult, "format" | "expiresOn"> & { expiresOn: string; mrzFormat: MrzResult["format"] };

export type IdCheckResult =
  | { ok: true; doc: CheckedDocument; bytes: Uint8Array; ext: "jpg" | "png" }
  | { ok: false; code: Exclude<IdCheckCode, "already_used"> };

const fail = (code: Exclude<IdCheckCode, "already_used">) => ({ ok: false, code }) as const;

// Reads the MRZ of an uploaded document and checks it against the account name and today's date (YYYY-MM-DD).
// Failures carry only a code: neither the OCR text nor the document number leaves this function.
export async function checkIdDocument(
  file: File,
  names: { firstName: string; lastName: string },
  todayIso: string,
): Promise<IdCheckResult> {
  if (file.size === 0 || file.size > PHOTO_MAX_BYTES) return fail("unreadable");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const ext = detectImageType(bytes);
  if (!ext) return fail("unreadable");

  let text: string;
  try {
    text = await recognizeMrz(bytes);
  } catch (error) {
    console.warn("ID OCR failed", errorSummary(error));
    return fail("unreadable");
  }

  const mrz = parseMrz(text);
  if (!mrz) return fail("unreadable");
  if (mrz.docType === "id_card" && mrz.issuingCountry !== "ROU") return fail("unsupported");
  // A permanent ID card has no expiry date: it cannot be checked, so it counts as unreadable.
  if (!mrz.expiresOn) return fail("unreadable");
  if (mrz.expiresOn < todayIso) return fail("expired");
  if (!nameMatches(names, [mrz.surname, mrz.givenNames])) return fail("name_mismatch");

  const { format, expiresOn, ...rest } = mrz;
  return { ok: true, doc: { ...rest, expiresOn, mrzFormat: format }, bytes, ext };
}
