import { listMessages, postMessage } from "@/data/chat";
import { checkSameOrigin, jsonError, readJson, requireApiUser, requireJson } from "@/lib/api-auth";
import { NO_STORE, requireConversation, tooManyRequests } from "@/lib/chat-api";
import { consumeChatAttempt } from "@/lib/chat-limit";
import { canPostConversation } from "@/lib/chat-rules";
import { chatMessageInputSchema } from "@/shared/chat";

type Ctx = { params: Promise<{ id: string }> };

/** Parses an optional ISO cursor; undefined when absent, null when unparseable. */
function parseCursor(value: string | null): Date | undefined | null {
  if (value === null) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Messages of a conversation: the newest page, or the ones after / before a cursor. */
export async function GET(req: Request, ctx: Ctx) {
  const guard = await requireApiUser(req);
  if (!guard.ok) return guard.response;
  const { id } = await ctx.params;
  const found = await requireConversation(id, guard.user.id);
  if (!found.ok) return found.response;

  const sp = new URL(req.url).searchParams;
  const after = parseCursor(sp.get("after"));
  const before = parseCursor(sp.get("before"));
  if (after === null || before === null) return jsonError("Invalid date", 400);
  if (after && before) return jsonError("Use either after or before", 400);

  return Response.json(await listMessages(id, { after, before }), { headers: NO_STORE });
}

/** Posts a message. The sender is always the session user. */
export async function POST(req: Request, ctx: Ctx) {
  const guard = await requireApiUser(req);
  if (!guard.ok) return guard.response;
  const crossOrigin = checkSameOrigin(req);
  if (crossOrigin) return crossOrigin;
  const notJson = requireJson(req);
  if (notJson) return notJson;
  const { id } = await ctx.params;
  const found = await requireConversation(id, guard.user.id);
  if (!found.ok) return found.response;

  const verdict = canPostConversation(found.access, guard.user.id);
  if (!verdict.ok) return jsonError(verdict.error, verdict.status);
  const parsed = chatMessageInputSchema.safeParse(await readJson(req));
  if (!parsed.success) return jsonError("Write a message of 1 to 2000 characters", 400);

  const limit = await consumeChatAttempt(guard.user.id);
  if (!limit.allowed) return tooManyRequests(limit.retryAfterSeconds);

  const message = await postMessage(id, guard.user.id, parsed.data.body);
  return Response.json({ conversationId: id, message });
}
