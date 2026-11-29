/**
 * What is safe to log about an error: its name and the driver's cause code.
 * Never log the error itself: a Drizzle error message embeds the query params (hashes, phone numbers).
 */
export function errorSummary(error: unknown): { error: string; code?: string } {
  const cause = error instanceof Error ? (error.cause as { code?: unknown } | undefined) : undefined;
  return {
    error: error instanceof Error ? error.name : "unknown",
    code: typeof cause?.code === "string" ? cause.code : undefined,
  };
}
