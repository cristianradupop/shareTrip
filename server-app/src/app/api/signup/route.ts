import { APIError } from "better-auth/api";
import { db } from "@/db/client";
import { upsertVerification, findByHash } from "@/data/identity";
import { auth } from "@/lib/auth";
import { checkSameOrigin, isUniqueViolation, jsonError } from "@/lib/api-auth";
import { buildEvent, recordEvent } from "@/lib/audit";
import { hashDocumentNumber } from "@/lib/id-hash";
import { checkIdDocument, type CheckedDocument } from "@/lib/identity-check";
import { errorSummary } from "@/lib/safe-error";
import { SIGNUP_LIMIT_MESSAGE, consumeSignupAttempt } from "@/lib/signup-limit";
import { deleteIdDocument, deleteProfilePhoto, uploadIdDocument, uploadProfilePhoto } from "@/lib/storage";
import { signUpSchema } from "@/lib/validators";
import type { IdCheckCode } from "@/shared/identity";

// The OCR of a photo can take several seconds on a cold serverless instance.
export const maxDuration = 60;

const FIELDS = ["username", "password", "firstName", "lastName", "email", "phone", "address", "birthDate", "gender"] as const;

async function removeIdImageBestEffort(path: string | null) {
  if (!path) return;
  try {
    await deleteIdDocument(path);
  } catch (error) {
    console.error("Could not clean up an ID image", errorSummary(error));
  }
}

/**
 * Creates the account: validate -> check the optional ID document -> upload photo and document -> sign up
 * (which also logs the user in) -> record the verification.
 */
export async function POST(req: Request) {
  const crossOrigin = checkSameOrigin(req);
  if (crossOrigin) return crossOrigin;
  // Every attempt counts, also invalid ones, and before the body or the photo is touched.
  const verdict = await consumeSignupAttempt(req);
  if (!verdict.allowed) {
    return Response.json(
      { ok: false, error: SIGNUP_LIMIT_MESSAGE },
      { status: 429, headers: { "Retry-After": String(verdict.retryAfterSeconds) } },
    );
  }
  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return jsonError("Invalid data", 400);
  }
  const raw = Object.fromEntries(FIELDS.map((f) => [f, String(formData.get(f) ?? "")]));
  const parsed = signUpSchema.safeParse(raw);
  if (!parsed.success) return jsonError(parsed.error.issues[0]?.message ?? "Invalid data", 400);
  const data = parsed.data;

  // The document is optional; a document that fails the check never blocks the sign-up: the account is created unverified.
  const documentField = formData.get("document");
  const document = documentField instanceof File && documentField.size > 0 ? documentField : null;
  let verified: { doc: CheckedDocument; bytes: Uint8Array; ext: "jpg" | "png"; docHash: string } | null = null;
  let documentError: IdCheckCode | null = null;
  if (document) {
    const checked = await checkIdDocument(document, { firstName: data.firstName, lastName: data.lastName }, new Date().toISOString().slice(0, 10));
    if (!checked.ok) {
      documentError = checked.code;
    } else {
      try {
        const docHash = await hashDocumentNumber(checked.doc.docType, checked.doc.issuingCountry, checked.doc.documentNumber);
        if (await findByHash(docHash)) documentError = "already_used";
        else verified = { doc: checked.doc, bytes: checked.bytes, ext: checked.ext, docHash };
      } catch (error) {
        console.error("Could not check the document", errorSummary(error));
        documentError = "unreadable";
      }
    }
  }

  const photo = formData.get("photo");
  if (!(photo instanceof File)) return jsonError("Upload at least one photo (JPG or PNG)", 400);
  const uploaded = await uploadProfilePhoto(photo);
  if (!uploaded.ok) return jsonError(uploaded.error, 400);

  // A failed private upload never blocks the sign-up: the account is created unverified.
  let idPath: string | null = null;
  if (verified) {
    try {
      const idUpload = await uploadIdDocument(verified.bytes, verified.ext);
      if (idUpload.ok) idPath = idUpload.path;
      else documentError = "unreadable";
    } catch (error) {
      console.error("Could not upload an ID image", errorSummary(error));
      documentError = "unreadable";
    }
  }

  let created: Awaited<ReturnType<typeof auth.api.signUpEmail>>;
  try {
    // nextCookies() sets the session cookie on this response.
    created = await auth.api.signUpEmail({
      body: {
        name: `${data.firstName} ${data.lastName}`,
        email: data.email,
        password: data.password,
        username: data.username,
        image: uploaded.url,
        firstName: data.firstName,
        lastName: data.lastName,
        phone: data.phone,
        address: data.address,
        birthDate: data.birthDate,
        gender: data.gender,
      },
    });
  } catch (e) {
    await deleteProfilePhoto(uploaded.url); // do not leave an orphan file behind
    await removeIdImageBestEffort(idPath);
    const message = e instanceof APIError ? e.message : "";
    if (/exist|taken|already/i.test(message)) return jsonError("That username or email is already in use", 409);
    return jsonError("Could not create the account. Please try again.", 400);
  }

  if (!verified || !idPath) return Response.json(documentError ? { ok: true, idError: documentError } : { ok: true });
  const { doc, docHash } = verified;
  const userId = created.user.id;
  try {
    await db.transaction(async (tx) => {
      await upsertVerification(tx, {
        userId,
        docType: doc.docType,
        mrzFormat: doc.mrzFormat,
        issuingCountry: doc.issuingCountry,
        expiresOn: doc.expiresOn,
        mrzSurname: doc.surname,
        mrzGivenNames: doc.givenNames,
        docHash,
        imagePath: idPath,
      });
      const name = `${data.firstName} ${data.lastName}`;
      const actor = { id: userId, name, role: "holder" as const };
      await recordEvent(tx, buildEvent("account.id_verified", actor, { type: "user", id: userId, label: name, email: data.email.toLowerCase() }));
    });
  } catch (error) {
    // The account exists; it just stays unverified and the user can retry from the profile.
    await removeIdImageBestEffort(idPath);
    if (isUniqueViolation(error)) return Response.json({ ok: true, idError: "already_used" });
    console.error("Could not save the verification", errorSummary(error));
    return Response.json({ ok: true, idError: "unreadable" });
  }
  return Response.json({ ok: true, verified: true });
}
