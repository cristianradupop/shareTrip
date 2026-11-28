import { listInbox } from "@/data/chat";
import { requireApiUser } from "@/lib/api-auth";
import { NO_STORE } from "@/lib/chat-api";

/** The caller's conversations (group chats of their trips, direct chats) with unread counts. */
export async function GET(req: Request) {
  const guard = await requireApiUser(req);
  if (!guard.ok) return guard.response;
  return Response.json(await listInbox(guard.user.id), { headers: NO_STORE });
}
