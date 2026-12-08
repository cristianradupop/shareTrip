import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { identityVerifications, travelerProfiles, user } from "@/db/schema";
import { deleteVerification } from "@/data/identity";
import { accountSubject, buildEvent, changedFields, recordEvent } from "@/lib/audit";
import {
  checkSameOrigin,
  jsonError,
  readJson,
  requireApiUser,
  requireJson,
  requireMultipart,
} from "@/lib/api-auth";
import { nameMatches } from "@/lib/name-match";
import { errorSummary } from "@/lib/safe-error";
import { deleteIdDocument, deleteProfilePhoto, uploadProfilePhoto } from "@/lib/storage";
import { TRAVEL_STYLES, birthDateAgeError, profileSchema } from "@/lib/validators";

async function removeProfilePhotoBestEffort(url: string | null | undefined) {
  try {
    await deleteProfilePhoto(url);
  } catch (error) {
    console.error("Could not clean up a profile photo", errorSummary(error));
  }
}

async function removeIdImageBestEffort(path: string | null | undefined) {
  if (!path) return;
  try {
    await deleteIdDocument(path);
  } catch (error) {
    console.error("Could not clean up an ID image", errorSummary(error));
  }
}

/** Lets a signed-in user edit their own profile. The row id always comes from the session. */
export async function PATCH(req: Request) {
  const crossOrigin = checkSameOrigin(req);
  if (crossOrigin) return crossOrigin;
  const guard = await requireApiUser(req);
  if (!guard.ok) return guard.response;

  const contentType = req.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  const multipart = contentType === "multipart/form-data";
  const badContentType = multipart ? requireMultipart(req) : requireJson(req);
  if (badContentType) return badContentType;

  let photo: File | undefined;
  const formFields: Record<string, string | string[]> = {};
  let body: unknown;
  if (multipart) {
    try {
      const form = await req.formData();
      for (const key of ["firstName", "lastName", "phone", "address", "birthDate", "gender", "bio"] as const) {
        const value = form.get(key);
        if (typeof value === "string") formFields[key] = value;
      }
      // An empty value is the client's way to clear the list.
      if (form.has("travelStyles")) {
        formFields.travelStyles = form.getAll("travelStyles").filter((v): v is string => typeof v === "string" && v !== "");
      }
      const photoField = form.get("photo");
      if (typeof photoField === "string") return jsonError("Photo must be an image file", 400);
      if (photoField) photo = photoField;
      body = formFields;
    } catch {
      return jsonError("Invalid form data", 400);
    }
  } else {
    body = await readJson(req);
  }

  const parsed = profileSchema.safeParse(body);
  const photoOnly = multipart && photo !== undefined && Object.keys(formFields).length === 0;
  if (!parsed.success && !photoOnly) {
    return jsonError(parsed.error.issues[0]?.message ?? "Invalid data", 400);
  }
  const { bio, travelStyles, ...values } = parsed.success ? parsed.data : {};
  const styles = travelStyles && TRAVEL_STYLES.filter((style) => travelStyles.includes(style));
  const newBio = bio === undefined ? undefined : bio === "" ? null : bio;

  let uploadedUrl: string | undefined;
  if (photo) {
    try {
      const uploaded = await uploadProfilePhoto(photo);
      if (!uploaded.ok) return jsonError(uploaded.error, 400);
      uploadedUrl = uploaded.url;
    } catch (error) {
      console.error("Could not upload a profile photo", errorSummary(error));
      return jsonError("Could not upload the photo. Try again.", 500);
    }
  }

  try {
    const result = await db.transaction(async (tx) => {
      const [before] = await tx.select().from(user).where(eq(user.id, guard.user.id)).for("update");
      if (!before) return null;
      if (values.birthDate !== undefined && values.birthDate !== before.birthDate) {
        const ageError = birthDateAgeError(values.birthDate);
        if (ageError) return { ageError };
      }

      const updates: Partial<typeof user.$inferInsert> = { ...values };
      if (values.firstName !== undefined || values.lastName !== undefined) {
        const firstName = values.firstName ?? before.firstName;
        const lastName = values.lastName ?? before.lastName;
        updates.name = `${firstName} ${lastName}`.trim();
      }
      if (uploadedUrl) updates.image = uploadedUrl;

      const fields = changedFields(before, updates, ["name", "image"]);
      if (updates.image !== undefined && before.image !== updates.image) fields.push("photo");
      if (Object.keys(updates).length > 0) {
        await tx.update(user).set(updates).where(eq(user.id, guard.user.id));
      }

      if (newBio !== undefined || styles !== undefined) {
        const [stored] = await tx
          .select()
          .from(travelerProfiles)
          .where(eq(travelerProfiles.userId, guard.user.id))
          .limit(1);
        if (newBio !== undefined && newBio !== (stored?.bio ?? null)) fields.push("bio");
        if (styles !== undefined && styles.join(",") !== (stored?.travelStyles ?? []).join(",")) fields.push("travelStyles");
        const provided = {
          ...(newBio !== undefined && { bio: newBio }),
          ...(styles !== undefined && { travelStyles: styles }),
        };
        await tx
          .insert(travelerProfiles)
          .values({ userId: guard.user.id, ...provided })
          .onConflictDoUpdate({ target: travelerProfiles.userId, set: { ...provided, updatedAt: new Date() } });
      }
      const actor = { id: guard.user.id, name: guard.user.name, role: "holder" as const };
      if (fields.length > 0) {
        await recordEvent(tx, buildEvent("account.edited", actor, accountSubject(before), { changedFields: fields }));
      }
      // A name that no longer matches the verified document drops the verification.
      let clearedImage: string | null = null;
      if (values.firstName !== undefined || values.lastName !== undefined) {
        const [verification] = await tx
          .select()
          .from(identityVerifications)
          .where(eq(identityVerifications.userId, guard.user.id))
          .limit(1);
        if (verification?.mrzSurname && verification.mrzGivenNames !== undefined) {
          const names = {
            firstName: values.firstName ?? before.firstName,
            lastName: values.lastName ?? before.lastName,
          };
          if (!nameMatches(names, [verification.mrzSurname, verification.mrzGivenNames])) {
            await deleteVerification(tx, guard.user.id);
            await recordEvent(tx, buildEvent("account.id_cleared", actor, accountSubject(before)));
            clearedImage = verification.imagePath;
          }
        }
      }
      return { oldImage: before.image, clearedImage };
    });
    if (!result) {
      if (uploadedUrl) await removeProfilePhotoBestEffort(uploadedUrl);
      return jsonError("Profile not found", 404);
    }
    if (result.ageError) {
      if (uploadedUrl) await removeProfilePhotoBestEffort(uploadedUrl);
      return jsonError(result.ageError, 400);
    }
    if (uploadedUrl && result.oldImage !== uploadedUrl) {
      await removeProfilePhotoBestEffort(result.oldImage);
    }
    if (result.clearedImage) {
      await removeIdImageBestEffort(result.clearedImage);
      return Response.json({ ok: true, verificationCleared: true });
    }
  } catch (error) {
    console.error("Could not update the profile", errorSummary(error));
    if (uploadedUrl) await removeProfilePhotoBestEffort(uploadedUrl);
    return jsonError("Could not update the profile", 500);
  }
  return Response.json({ ok: true });
}
