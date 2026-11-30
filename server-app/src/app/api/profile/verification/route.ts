import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { identityVerifications, user } from "@/db/schema";
import { deleteVerification, findByHash, upsertVerification } from "@/data/identity";
import { accountSubject, buildEvent, recordEvent } from "@/lib/audit";
import { checkSameOrigin, isUniqueViolation, jsonError, requireApiUser, requireMultipart } from "@/lib/api-auth";
import { hashDocumentNumber } from "@/lib/id-hash";
import { checkIdDocument } from "@/lib/identity-check";
import { errorSummary } from "@/lib/safe-error";
import { deleteIdDocument, uploadIdDocument } from "@/lib/storage";
import { VERIFICATION_LIMIT_MESSAGE, consumeVerificationAttempt } from "@/lib/verification-limit";
import { ID_CHECK_MESSAGES, type IdCheckCode, type IdVerificationView } from "@/shared/identity";

// The OCR of a photo can take several seconds on a cold serverless instance.
export const maxDuration = 60;

const today = () => new Date().toISOString().slice(0, 10);

function idFailure(code: IdCheckCode) {
  return Response.json({ ok: false, error: ID_CHECK_MESSAGES[code], idError: code }, { status: 422 });
}

async function removeImageBestEffort(path: string | null | undefined) {
  if (!path) return;
  try {
    await deleteIdDocument(path);
  } catch (error) {
    console.error("Could not clean up an ID image", errorSummary(error));
  }
}

function toView(row: { docType: string; issuingCountry: string; expiresOn: string; verifiedAt: Date }): IdVerificationView {
  return {
    verified: row.expiresOn >= today(),
    docType: row.docType === "passport" ? "passport" : "id_card",
    issuingCountry: row.issuingCountry,
    expiresOn: row.expiresOn,
    verifiedAt: row.verifiedAt.toISOString(),
  };
}

async function currentVerification(userId: string) {
  const [row] = await db.select().from(identityVerifications).where(eq(identityVerifications.userId, userId)).limit(1);
  return row?.imagePath ? row : null;
}

/** The caller's own verification, or null. The user id always comes from the session. */
export async function GET(req: Request) {
  const guard = await requireApiUser(req);
  if (!guard.ok) return guard.response;
  const row = await currentVerification(guard.user.id);
  return Response.json({ verification: row ? toView(row) : null });
}

/** Verifies (or replaces) the caller's document: check -> hash -> private upload -> write, old image deleted after commit. */
export async function POST(req: Request) {
  const crossOrigin = checkSameOrigin(req);
  if (crossOrigin) return crossOrigin;
  const guard = await requireApiUser(req);
  if (!guard.ok) return guard.response;
  const notMultipart = requireMultipart(req);
  if (notMultipart) return notMultipart;

  const verdict = await consumeVerificationAttempt(guard.user.id);
  if (!verdict.allowed) {
    return Response.json(
      { ok: false, error: VERIFICATION_LIMIT_MESSAGE },
      { status: 429, headers: { "Retry-After": String(verdict.retryAfterSeconds) } },
    );
  }

  let document: FormDataEntryValue | null;
  try {
    document = (await req.formData()).get("document");
  } catch {
    return jsonError("Invalid form data", 400);
  }
  if (!(document instanceof File) || document.size === 0) return jsonError("Upload a photo of your document (JPG or PNG)", 400);

  const [account] = await db.select().from(user).where(eq(user.id, guard.user.id)).limit(1);
  if (!account) return jsonError("Profile not found", 404);

  const checked = await checkIdDocument(document, { firstName: account.firstName, lastName: account.lastName }, today());
  if (!checked.ok) return idFailure(checked.code);

  const { doc } = checked;
  const docHash = await hashDocumentNumber(doc.docType, doc.issuingCountry, doc.documentNumber);
  const owner = await findByHash(docHash);
  if (owner && owner.userId !== guard.user.id) return idFailure("already_used");

  let uploaded;
  try {
    uploaded = await uploadIdDocument(checked.bytes, checked.ext);
  } catch (error) {
    console.error("Could not upload an ID image", errorSummary(error));
    return jsonError("Could not save the document. Try again.", 500);
  }
  if (!uploaded.ok) return jsonError(uploaded.error, 500);

  const row = {
    userId: guard.user.id,
    docType: doc.docType,
    mrzFormat: doc.mrzFormat,
    issuingCountry: doc.issuingCountry,
    expiresOn: doc.expiresOn,
    mrzSurname: doc.surname,
    mrzGivenNames: doc.givenNames,
    docHash,
    imagePath: uploaded.path,
  };
  let previousPath: string | null = null;
  try {
    await db.transaction(async (tx) => {
      // Locked so two concurrent replacements cannot both read the same old image and leak one.
      const [previous] = await tx.select().from(identityVerifications).where(eq(identityVerifications.userId, guard.user.id)).limit(1).for("update");
      previousPath = previous?.imagePath ?? null;
      await upsertVerification(tx, row);
      const actor = { id: guard.user.id, name: account.name, role: "holder" as const };
      await recordEvent(tx, buildEvent(previous?.imagePath ? "account.id_replaced" : "account.id_verified", actor, accountSubject(account)));
    });
  } catch (error) {
    await removeImageBestEffort(uploaded.path);
    if (isUniqueViolation(error)) return idFailure("already_used");
    console.error("Could not save the verification", errorSummary(error));
    return jsonError("Could not save the document. Try again.", 500);
  }
  if (previousPath && previousPath !== uploaded.path) await removeImageBestEffort(previousPath);

  return Response.json({ ok: true, verification: toView({ ...row, verifiedAt: new Date() }) });
}

/** Removes the caller's verification and its private image. */
export async function DELETE(req: Request) {
  const crossOrigin = checkSameOrigin(req);
  if (crossOrigin) return crossOrigin;
  const guard = await requireApiUser(req);
  if (!guard.ok) return guard.response;

  const previous = await currentVerification(guard.user.id);
  if (!previous) return jsonError("No document", 404);
  const [account] = await db.select().from(user).where(eq(user.id, guard.user.id)).limit(1);
  if (!account) return jsonError("Profile not found", 404);

  try {
    await db.transaction(async (tx) => {
      await deleteVerification(tx, guard.user.id);
      const actor = { id: guard.user.id, name: account.name, role: "holder" as const };
      await recordEvent(tx, buildEvent("account.id_removed", actor, accountSubject(account)));
    });
  } catch (error) {
    console.error("Could not remove the verification", errorSummary(error));
    return jsonError("Could not remove the document", 500);
  }
  await removeImageBestEffort(previous.imagePath);
  return Response.json({ ok: true });
}
