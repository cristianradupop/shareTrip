import { isResetTokenValid } from "@/data/password-reset";
import { checkSameOrigin, jsonError, readJson, requireJson } from "@/lib/api-auth";
import { hashResetToken } from "@/lib/reset-token";
import { errorSummary } from "@/lib/safe-error";
import { resetTokenSchema } from "@/lib/validators";

/** Tells the reset page whether a link is still usable, without consuming it. */
export async function POST(req: Request) {
  const crossOrigin = checkSameOrigin(req);
  if (crossOrigin) return crossOrigin;
  const badContentType = requireJson(req);
  if (badContentType) return badContentType;

  const body = await readJson(req);
  const token = resetTokenSchema.safeParse(
    typeof body === "object" && body !== null ? (body as { token?: unknown }).token : undefined,
  );
  if (!token.success) return Response.json({ ok: true, valid: false });
  try {
    return Response.json({ ok: true, valid: await isResetTokenValid(hashResetToken(token.data)) });
  } catch (error) {
    // Never log the error itself: a Drizzle error message embeds the query params (the token hash).
    console.error("Could not check a reset link", errorSummary(error));
    return jsonError("Could not check the link", 500);
  }
}
