/**
 * What is safe to log about an error: its name and a code. The code is the driver's cause code, else the
 * error's own code when it looks like a system/SMTP code (ECONNECTION, EAUTH).
 * Never log the error itself: a Drizzle error message embeds the query params (hashes, phone numbers).
 */
export function errorSummary(error: unknown): { error: string; code?: string } {
  const cause = error instanceof Error ? (error.cause as { code?: unknown } | undefined) : undefined;
  const own = error instanceof Error ? (error as { code?: unknown }).code : undefined;
  const code =
    typeof cause?.code === "string" ? cause.code : typeof own === "string" && /^E[A-Z]+$/.test(own) ? own : undefined;
  return {
    error: error instanceof Error ? error.name : "unknown",
    code,
  };
}
