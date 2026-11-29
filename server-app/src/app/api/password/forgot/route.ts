import { after } from "next/server";
import { checkSameOrigin, jsonError, readJson, requireJson } from "@/lib/api-auth";
import { deliverResetLink } from "@/lib/password-reset";
import { consumeResetAttempt } from "@/lib/reset-limit";
import { errorSummary } from "@/lib/safe-error";
import { forgotPasswordSchema } from "@/lib/validators";

/**
 * Asks for a reset link. The answer is the same for every well-formed email (known, unknown or over a limit);
 * the lookup and the mail run after the response, so neither status nor timing reveals whether an account exists.
 */
export async function POST(req: Request) {
  const crossOrigin = checkSameOrigin(req);
  if (crossOrigin) return crossOrigin;
  const badContentType = requireJson(req);
  if (badContentType) return badContentType;

  const parsed = forgotPasswordSchema.safeParse(await readJson(req));
  if (!parsed.success) return jsonError(parsed.error.issues[0]?.message ?? "Invalid data", 400);
  const { email } = parsed.data;

  try {
    if (await consumeResetAttempt(req, email)) after(() => deliverResetLink(email));
  } catch (error) {
    // Same answer as every other request; never log the error itself (its params hold the IP and email hash).
    console.error("Could not count a reset request", errorSummary(error));
  }
  return Response.json({ ok: true });
}
