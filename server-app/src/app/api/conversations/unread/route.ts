import { countUnread } from "@/data/chat";
import { requireApiUser } from "@/lib/api-auth";
import { NO_STORE } from "@/lib/chat-api";

/** Total unread messages of the caller, and whether they ever sent one. */
export async function GET(req: Request) {
  const guard = await requireApiUser(req);
  if (!guard.ok) return guard.response;
  return Response.json(await countUnread(guard.user.id), { headers: NO_STORE });
}
