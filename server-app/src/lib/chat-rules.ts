import type { RuleResult } from "@/lib/join-rules";

export type ConversationAccess = {
  kind: "group" | "direct";
  organizerId: string;
  /** Null for a group chat. */
  joinerId: string | null;
  isMember: boolean;
  tripStatus: "active" | "full" | "cancelled";
};

export type DirectStartContext = {
  organizerId: string;
  status: "active" | "full" | "cancelled";
  /** The target joiner has a request or a membership on the trip. */
  targetHasLink: boolean;
};

const refuse = (status: number, error: string): { ok: false; status: number; error: string } => ({ ok: false, status, error });

export function canReadConversation(ctx: ConversationAccess, userId: string): boolean {
  if (ctx.organizerId === userId) return true;
  if (ctx.kind === "group") return ctx.isMember;
  return ctx.joinerId === userId;
}

export function canPostConversation(ctx: ConversationAccess, userId: string): RuleResult {
  if (!canReadConversation(ctx, userId)) return refuse(403, "You are not part of this conversation");
  if (ctx.tripStatus === "cancelled") return refuse(409, "This trip was cancelled");
  return { ok: true };
}

export function checkCanStartDirect(
  ctx: DirectStartContext,
  callerId: string,
  joinerId?: string,
): { ok: true; joinerId: string } | { ok: false; status: number; error: string } {
  if (ctx.organizerId !== callerId) {
    if (joinerId !== undefined && joinerId !== callerId) return refuse(403, "You can only message the organizer as yourself");
    if (ctx.status === "cancelled") return refuse(409, "This trip was cancelled");
    return { ok: true, joinerId: callerId };
  }
  if (!joinerId) return refuse(400, "Choose who to message");
  if (joinerId === callerId) return refuse(400, "You cannot message yourself");
  if (!ctx.targetHasLink) return refuse(403, "This person has no request or membership on your trip");
  if (ctx.status === "cancelled") return refuse(409, "This trip was cancelled");
  return { ok: true, joinerId };
}
