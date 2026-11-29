import { getOrganizerTrips, getOrganizerTripsPage } from "@/data/trips";
import { requireApiUser } from "@/lib/api-auth";
import { parsePaging } from "@/shared/pagination";

export async function GET(req: Request) {
  const guard = await requireApiUser(req);
  if (!guard.ok) return guard.response;

  const params = new URL(req.url).searchParams;
  // `limit` is the dashboard preview (legacy shape); without it the list is paged.
  const raw = Number.parseInt(params.get("limit") ?? "", 10);
  if (Number.isFinite(raw) && raw > 0) {
    return Response.json({ trips: await getOrganizerTrips(guard.user.id, Math.min(raw, 50)) });
  }
  const { items, ...meta } = await getOrganizerTripsPage(guard.user.id, parsePaging(params.get("page"), params.get("size")));
  return Response.json({ trips: items, ...meta });
}
