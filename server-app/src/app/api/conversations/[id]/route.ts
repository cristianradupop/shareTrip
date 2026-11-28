import { getConversationDetail } from "@/data/chat";
import { jsonError, requireApiUser } from "@/lib/api-auth";
import { NO_STORE, requireConversation } from "@/lib/chat-api";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: Request, ctx: Ctx) {
  const guard = await requireApiUser(req);
  if (!guard.ok) return guard.response;
  const { id } = await ctx.params;
  const found = await requireConversation(id, guard.user.id);
  if (!found.ok) return found.response;

  const conversation = await getConversationDetail(id, guard.user.id);
  if (!conversation) return jsonError("Conversation not found", 404);
  return Response.json({ conversation }, { headers: NO_STORE });
}
