import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db/client";
import { account, identityVerifications, session, user } from "@/db/schema";
import { deleteVerification } from "@/data/identity";
import { auth } from "@/lib/auth";
import { checkSameOrigin, isUniqueViolation, jsonError, readJson, requireApiAdmin, requireJson } from "@/lib/api-auth";
import { accountSubject, buildEvent, changedFields, recordEvent } from "@/lib/audit";
import { nameMatches } from "@/lib/name-match";
import { errorSummary } from "@/lib/safe-error";
import { deleteIdDocument } from "@/lib/storage";
import { adminUserSchema, birthDateAgeError, signUpSchema } from "@/lib/validators";

type Ctx = { params: Promise<{ id: string }> };

async function removeIdImageBestEffort(path: string | null) {
  if (!path) return;
  try {
    await deleteIdDocument(path);
  } catch (error) {
    console.error("Could not clean up an ID image", errorSummary(error));
  }
}

const updateSchema = adminUserSchema.extend({
  // Optional: leave empty to keep the current password.
  password: z.union([z.literal(""), signUpSchema.shape.password]).optional(),
});

export async function PATCH(req: Request, ctx: Ctx) {
  const crossOrigin = checkSameOrigin(req);
  if (crossOrigin) return crossOrigin;
  const guard = await requireApiAdmin(req);
  if (!guard.ok) return guard.response;
  const notJson = requireJson(req);
  if (notJson) return notJson;
  const { id } = await ctx.params;

  const parsed = updateSchema.safeParse(await readJson(req));
  if (!parsed.success) return jsonError(parsed.error.issues[0]?.message ?? "Invalid data", 400);
  const { password, ...d } = parsed.data;
  if (id === guard.user.id && d.role !== "admin") return jsonError("You cannot remove your own admin role", 400);

  const actor = { id: guard.user.id, name: guard.user.name, role: "admin" as const };
  let clearedImage: string | null = null;
  let outcome: { found: boolean; ageError: string | null };
  try {
    outcome = await db.transaction(async (tx) => {
      const [before] = await tx.select().from(user).where(eq(user.id, id)).for("update");
      if (!before) return { found: false, ageError: null };
      if (d.birthDate !== before.birthDate) {
        const ageError = birthDateAgeError(d.birthDate);
        if (ageError) return { found: true, ageError };
      }
      // Compare the normalised values we write. name/displayUsername are derived, so they are not listed.
      const fields = changedFields(
        before,
        {
          username: d.username.toLowerCase(),
          email: d.email.toLowerCase(),
          firstName: d.firstName,
          lastName: d.lastName,
          phone: d.phone,
          address: d.address,
          birthDate: d.birthDate,
          gender: d.gender,
        },
      );
      if (password) fields.push("password");
      const subject = accountSubject(before);
      await tx
        .update(user)
        .set({
          name: `${d.firstName} ${d.lastName}`,
          email: d.email.toLowerCase(),
          username: d.username.toLowerCase(),
          displayUsername: d.username,
          firstName: d.firstName,
          lastName: d.lastName,
          phone: d.phone,
          address: d.address,
          birthDate: d.birthDate,
          gender: d.gender,
          role: d.role,
        })
        .where(eq(user.id, id));
      if (password) {
        const hash = await (await auth.$context).password.hash(password);
        await tx.update(account).set({ password: hash }).where(eq(account.userId, id));
        await tx.delete(session).where(eq(session.userId, id)); // a new password logs the user out everywhere
      }
      if (fields.length > 0) {
        await recordEvent(tx, buildEvent("account.edited", actor, subject, { changedFields: fields }));
      }
      if (before.role !== d.role) {
        await recordEvent(tx, buildEvent("account.role_changed", actor, subject, { newRole: d.role }));
      }
      // A name that no longer matches the verified document drops the verification.
      const [verification] = await tx.select().from(identityVerifications).where(eq(identityVerifications.userId, id)).limit(1);
      if (
        verification?.mrzSurname &&
        verification.mrzGivenNames !== undefined &&
        !nameMatches({ firstName: d.firstName, lastName: d.lastName }, [verification.mrzSurname, verification.mrzGivenNames])
      ) {
        await deleteVerification(tx, id);
        await recordEvent(tx, buildEvent("account.id_cleared", actor, subject));
        clearedImage = verification.imagePath;
      }
      return { found: true, ageError: null };
    });
  } catch (e) {
    if (isUniqueViolation(e)) return jsonError("That username or email is already in use", 409);
    return jsonError("Could not update the user", 400);
  }
  if (!outcome.found) return jsonError("User not found", 404);
  if (outcome.ageError) return jsonError(outcome.ageError, 400);
  await removeIdImageBestEffort(clearedImage);
  return Response.json({ ok: true });
}

export async function DELETE(req: Request, ctx: Ctx) {
  const crossOrigin = checkSameOrigin(req);
  if (crossOrigin) return crossOrigin;
  const guard = await requireApiAdmin(req);
  if (!guard.ok) return guard.response;
  const { id } = await ctx.params;

  if (id === guard.user.id) return jsonError("You cannot delete your own account", 400);
  // Sessions, accounts, trips and memberships are removed by ON DELETE CASCADE.
  let imagePath: string | null = null;
  const found = await db.transaction(async (tx) => {
    const [before] = await tx.select().from(user).where(eq(user.id, id)).for("update");
    if (!before) return false;
    const [verification] = await tx.select().from(identityVerifications).where(eq(identityVerifications.userId, id)).limit(1);
    imagePath = verification?.imagePath ?? null;
    await tx.delete(user).where(eq(user.id, id));
    const actor = { id: guard.user.id, name: guard.user.name, role: "admin" as const };
    await recordEvent(tx, buildEvent("account.deleted", actor, accountSubject(before)));
    return true;
  });
  if (!found) return jsonError("User not found", 404);
  await removeIdImageBestEffort(imagePath);
  return Response.json({ ok: true });
}
