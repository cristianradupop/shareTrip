import "server-only";
import { createHmac } from "node:crypto";
import type { IdDocType } from "@/shared/identity";

// Keyed hash of the document number: lets us refuse a document used by two accounts
// without storing the number itself.
export async function hashDocumentNumber(docType: IdDocType, country: string, number: string): Promise<string> {
  const secret = process.env.IDENTITY_HASH_SECRET;
  if (!secret) throw new Error("IDENTITY_HASH_SECRET is not set");
  return createHmac("sha256", secret).update(`${docType}|${country}|${number}`).digest("hex");
}
