import { getJoinerRequests } from "@/data/requests";
import { requireApiUser } from "@/lib/api-auth";
import { pageInfo, parsePaging } from "@/shared/paging";

export async function GET(req: Request) {
  const guard = await requireApiUser(req);
  if (!guard.ok) return guard.response;

  const { page, limit } = parsePaging(new URL(req.url).searchParams);
  const { requests, total } = await getJoinerRequests(guard.user.id, { page, limit });
  return Response.json({ requests, ...pageInfo(total, page, limit) }, { headers: { "Cache-Control": "private, no-store" } });
}
