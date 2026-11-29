import { and, eq, ne } from "drizzle-orm";
import { db } from "@/db/client";
import { account, session } from "@/db/schema";
import { accountSubject, buildEvent, recordEvent } from "@/lib/audit";
import { auth } from "@/lib/auth";
import { checkSameOrigin, jsonError, readJson, requireApiUser, requireJson } from "@/lib/api-auth";
import { clearPasswordAttempts, consumePasswordAttempt } from "@/lib/password-limit";
import { changePasswordSchema } from "@/lib/validators";

/** Lets a signed-in user change their own password. Other sessions are signed out; the current one stays. */
export async function POST(req: Request) {
  const crossOrigin = checkSameOrigin(req);
  if (crossOrigin) return crossOrigin;
  const guard = await requireApiUser(req);
  if (!guard.ok) return guard.response;
  const badContentType = requireJson(req);
  if (badContentType) return badContentType;

  const parsed = changePasswordSchema.safeParse(await readJson(req));
  if (!parsed.success) return jsonError(parsed.error.issues[0]?.message ?? "Invalid data", 400);
  const { currentPassword, newPassword } = parsed.data;

  const verdict = await consumePasswordAttempt(guard.user.id);
  if (!verdict.allowed) {
    const res = jsonError("Too many attempts. Try again later.", 429);
    res.headers.set("Retry-After", String(verdict.retryAfterSeconds));
    return res;
  }

  const [credential] = await db
    .select()
    .from(account)
    .where(and(eq(account.userId, guard.user.id), eq(account.providerId, "credential")))
    .limit(1);
  if (!credential?.password) return jsonError("This account has no password to change", 400);

  const ctx = await auth.$context;
  if (!(await ctx.password.verify({ password: currentPassword, hash: credential.password }))) {
    return jsonError("Current password is incorrect", 400);
  }
  const hash = await ctx.password.hash(newPassword);

  try {
    await db.transaction(async (tx) => {
      await tx.update(account).set({ password: hash }).where(eq(account.id, credential.id));
      await tx.delete(session).where(and(eq(session.userId, guard.user.id), ne(session.id, guard.sessionId)));
      await clearPasswordAttempts(tx, guard.user.id);
      const actor = { id: guard.user.id, name: guard.user.name, role: "holder" as const };
      await recordEvent(tx, buildEvent("account.password_changed", actor, accountSubject(guard.user)));
    });
  } catch (error) {
    // Never log the error itself: a Drizzle error message embeds the query params (the new hash).
    const cause = error instanceof Error ? (error.cause as { code?: unknown } | undefined) : undefined;
    console.error("Could not change the password", {
      error: error instanceof Error ? error.name : "unknown",
      code: typeof cause?.code === "string" ? cause.code : undefined,
    });
    return jsonError("Could not change the password", 500);
  }
  return Response.json({ ok: true });
}
