import { isResetTokenValid, resetPasswordWithToken } from "@/data/password-reset";
import { checkSameOrigin, jsonError, readJson, requireJson } from "@/lib/api-auth";
import { auth } from "@/lib/auth";
import { hashResetToken } from "@/lib/reset-token";
import { errorSummary } from "@/lib/safe-error";
import { RESET_LINK_INVALID, resetPasswordSchema } from "@/lib/validators";

/** Sets a new password from a reset link. The token is single use; all sessions of the account are signed out. */
export async function POST(req: Request) {
  const crossOrigin = checkSameOrigin(req);
  if (crossOrigin) return crossOrigin;
  const badContentType = requireJson(req);
  if (badContentType) return badContentType;

  const parsed = resetPasswordSchema.safeParse(await readJson(req));
  if (!parsed.success) return jsonError(parsed.error.issues[0]?.message ?? "Invalid data", 400);
  const { token, newPassword } = parsed.data;

  try {
    const hash = hashResetToken(token);
    if (!(await isResetTokenValid(hash))) return jsonError(RESET_LINK_INVALID, 400);
    const ctx = await auth.$context;
    const user = await resetPasswordWithToken(hash, await ctx.password.hash(newPassword));
    if (!user) return jsonError(RESET_LINK_INVALID, 400);
  } catch (error) {
    console.error("Could not reset the password", errorSummary(error));
    return jsonError("Could not reset the password", 500);
  }
  return Response.json({ ok: true });
}
