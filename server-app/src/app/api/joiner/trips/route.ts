import { getJoinerTrips, getJoinerTripsPage, getSuggestedTrips } from "@/data/trips";
import { getJoinerRequests, getJoinerRequestsPage } from "@/data/requests";
import { jsonError, requireApiUser } from "@/lib/api-auth";
import { parsePaging } from "@/shared/pagination";

export async function GET(req: Request) {
  const guard = await requireApiUser(req);
  if (!guard.ok) return guard.response;

  // `list` selects one paged section; without it the legacy full shape is returned.
  const params = new URL(req.url).searchParams;
  const list = params.get("list");
  if (list !== null) {
    if (list !== "trips" && list !== "requests") return jsonError("Unknown list", 400);
    const paging = parsePaging(params.get("page"), params.get("size"));
    if (list === "trips") {
      const { items, ...meta } = await getJoinerTripsPage(guard.user.id, paging);
      return Response.json({ trips: items, ...meta });
    }
    const { items, ...meta } = await getJoinerRequestsPage(guard.user.id, paging);
    return Response.json({ requests: items, ...meta });
  }

  const [trips, requests, suggestedTrips] = await Promise.all([
    getJoinerTrips(guard.user.id),
    getJoinerRequests(guard.user.id),
    getSuggestedTrips(guard.user.id, 3),
  ]);
  return Response.json({ trips, requests, suggestedTrips });
}
