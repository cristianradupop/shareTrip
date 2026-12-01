// Pure rating rules (no DB, no server-only): who may rate a trip's organizer, and when.

import type { RuleResult } from "@/lib/join-rules";

export type RatingContext = {
  organizerId: string;
  status: "active" | "full" | "cancelled";
  departureDate: string; // YYYY-MM-DD
  returnDate: string | null; // null = single-day trip
  isMember: boolean;
  alreadyRated: boolean;
};

const refuse = (status: number, error: string): RuleResult => ({ ok: false, status, error });

/** A trip is finished once its last day (return date, else departure date) is before `today` (YYYY-MM-DD, UTC). */
export function isTripFinished(t: Pick<RatingContext, "departureDate" | "returnDate">, today: string): boolean {
  return (t.returnDate ?? t.departureDate) < today;
}

export function checkCanRate(ctx: RatingContext, userId: string, today: string): RuleResult {
  if (ctx.organizerId === userId) return refuse(403, "You cannot rate your own trip");
  if (!ctx.isMember) return refuse(403, "Only members of this trip can rate its organizer");
  if (ctx.status === "cancelled") return refuse(409, "This trip was cancelled");
  if (!isTripFinished(ctx, today)) return refuse(409, "You can rate the organizer once the trip is over");
  if (ctx.alreadyRated) return refuse(409, "You already rated this organizer");
  return { ok: true };
}
