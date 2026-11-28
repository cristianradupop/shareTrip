import { z } from "zod";
import { findDirect, loadDirectStart, startDirect } from "@/data/chat";
import { checkSameOrigin, jsonError, readJson, requireApiUser, requireJson } from "@/lib/api-auth";
import { NO_STORE, tooManyRequests } from "@/lib/chat-api";
import { consumeChatAttempt } from "@/lib/chat-limit";
import { checkCanStartDirect } from "@/lib/chat-rules";
import { directStartSchema } from "@/shared/chat";

/** The caller's direct chat for a trip (an organizer names the joiner), if it exists yet. */
export async function GET(req: Request) {
  const guard = await requireApiUser(req);
  if (!guard.ok) return guard.response;
  const sp = new URL(req.url).searchParams;
  const tripId = sp.get("tripId") ?? "";
  if (!z.uuid().safeParse(tripId).success) return jsonError("Trip not found", 404);
  const joinerId = sp.get("joinerId") || undefined;
  const userId = guard.user.id;

  const trip = await loadDirectStart(tripId, joinerId && joinerId !== userId ? joinerId : undefined);
  if (!trip) return jsonError("Trip not found", 404);

  let result;
  if (joinerId && joinerId !== userId) {
    if (trip.organizerId !== userId) return jsonError("You can only look up your own conversations", 403);
    result = await findDirect(tripId, joinerId, userId);
    if (result && !result.conversationId && !trip.targetHasLink) {
      return jsonError("This person has no request or membership on your trip", 403);
    }
  } else {
    if (trip.organizerId === userId) return jsonError("Choose who to message", 400);
    result = await findDirect(tripId, userId);
  }
  if (!result) return jsonError("Trip not found", 404);
  return Response.json(result, { headers: NO_STORE });
}

/** Starts a direct chat with its first message. The sender is always the session user. */
export async function POST(req: Request) {
  const guard = await requireApiUser(req);
  if (!guard.ok) return guard.response;
  const crossOrigin = checkSameOrigin(req);
  if (crossOrigin) return crossOrigin;
  const notJson = requireJson(req);
  if (notJson) return notJson;
  const parsed = directStartSchema.safeParse(await readJson(req));
  if (!parsed.success) return jsonError("Write a message of 1 to 2000 characters", 400);
  const { tripId, joinerId, body } = parsed.data;
  const user = guard.user;

  const trip = await loadDirectStart(tripId, joinerId);
  if (!trip) return jsonError("Trip not found", 404);
  const verdict = checkCanStartDirect(trip, user.id, joinerId);
  if (!verdict.ok) return jsonError(verdict.error, verdict.status);

  const limit = await consumeChatAttempt(user.id);
  if (!limit.allowed) return tooManyRequests(limit.retryAfterSeconds);

  const started = await startDirect(tripId, verdict.joinerId, { id: user.id, name: user.name, role: "user" }, body);
  return Response.json(started);
}
