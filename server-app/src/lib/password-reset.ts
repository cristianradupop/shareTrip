import "server-only";
import { findUserByEmail, pruneExpiredResetTokens, storeResetToken } from "@/data/password-reset";
import { mailConfigured, sendMail } from "@/lib/mailer";
import { buildResetEmail } from "@/lib/reset-email";
import { RESET_TOKEN_TTL_MS, hashResetToken, newResetToken, resetLink } from "@/lib/reset-token";
import { errorSummary } from "@/lib/safe-error";

/**
 * Mails a reset link when the address belongs to an account. Runs after the response, so the caller
 * learns nothing from it. Never throws; logs only an error summary, never the address or the token.
 */
export async function deliverResetLink(email: string): Promise<void> {
  if (!mailConfigured() || !process.env.BETTER_AUTH_URL) {
    console.warn("Password reset requested but mail is not configured");
    return;
  }
  try {
    const user = await findUserByEmail(email.trim().toLowerCase());
    if (!user) return;
    const token = newResetToken();
    const url = resetLink(token);
    const now = Date.now();
    await pruneExpiredResetTokens(new Date(now));
    await storeResetToken(user.id, hashResetToken(token), new Date(now + RESET_TOKEN_TTL_MS));
    await sendMail({ to: user.email, ...buildResetEmail({ name: user.name, url }) });
  } catch (error) {
    console.error("Could not send the password reset email", errorSummary(error));
  }
}
