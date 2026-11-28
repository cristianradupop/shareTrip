import { markRead } from "@/data/chat";
import { checkSameOrigin, requireApiUser, requireJson } from "@/lib/api-auth";
import { requireConversation } from "@/lib/chat-api";

type Ctx = { params: Promise<{ id: string }> };

/** Marks the conversation read for the caller and answers the new unread counts. */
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

  return Response.json(await markRead(id, guard.user.id));
}
