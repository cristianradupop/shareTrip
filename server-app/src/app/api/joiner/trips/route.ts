import { getJoinerTripsPage, getSuggestedTrips, getUpcomingJoinerTrips } from "@/data/trips";
import { getJoinerRequestsPage, getRecentJoinerRequests } from "@/data/requests";
import { jsonError, requireApiUser } from "@/lib/api-auth";
import { parsePaging } from "@/shared/pagination";

// Previews (`limit`) are bounded lists for the dashboard, exempt from paging (ADR 0007).
const MAX_PREVIEW = 50;

export async function GET(req: Request) {
  const guard = await requireApiUser(req);
  if (!guard.ok) return guard.response;

  const params = new URL(req.url).searchParams;
  const list = params.get("list");
  if (list !== "trips" && list !== "requests" && list !== "suggested") return jsonError("Unknown list", 400);

  const parsed = Number.parseInt(params.get("limit") ?? "", 10);
  const limit = Number.isInteger(parsed) && parsed > 0 ? Math.min(parsed, MAX_PREVIEW) : null;

  if (list === "suggested") {
    if (limit === null) return jsonError("Missing limit", 400);
    return Response.json({ suggestedTrips: await getSuggestedTrips(guard.user.id, limit) });
  }

  if (limit !== null) {
    if (list === "trips") {
      if (params.get("when") !== "upcoming") return jsonError("Unknown filter", 400);
      return Response.json({ trips: await getUpcomingJoinerTrips(guard.user.id, limit) });
    }
    return Response.json({ requests: await getRecentJoinerRequests(guard.user.id, limit) });
  }

  const paging = parsePaging(params.get("page"), params.get("size"));
  if (list === "trips") {
    if (params.has("when") && params.get("when") !== "past") return jsonError("Unknown filter", 400);
    const { items, ...meta } = params.has("when")
      ? await getJoinerTripsPage(guard.user.id, paging, "past")
      : await getJoinerTripsPage(guard.user.id, paging);
    return Response.json({ trips: items, ...meta });
  }
  const { items, ...meta } = await getJoinerRequestsPage(guard.user.id, paging);
  return Response.json({ requests: items, ...meta });
}
