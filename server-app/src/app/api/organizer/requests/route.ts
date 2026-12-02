import { getOrganizerPendingRequests } from "@/data/trips";
import { jsonError, requireApiUser } from "@/lib/api-auth";

const DEFAULT_LIMIT = 3;
const MAX_LIMIT = 10;

/** The newest pending requests across the caller's own open trips. */
export async function GET(req: Request) {
  const guard = await requireApiUser(req);
  if (!guard.ok) return guard.response;

  const raw = new URL(req.url).searchParams.get("limit");
  const limit = raw === null ? DEFAULT_LIMIT : /^\d+$/.test(raw) ? Number(raw) : NaN;
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) return jsonError("Invalid limit", 400);

  const requests = await getOrganizerPendingRequests(guard.user.id, limit);
  return Response.json({ requests }, { headers: { "Cache-Control": "private, no-store" } });
}
