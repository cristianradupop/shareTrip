import { getTripsSince } from "@/data/trips";
import { getApiSession, jsonError } from "@/lib/api-auth";
import { feedViewer, parseFeedCity, parseFeedCountry, parseFeedMonth } from "@/lib/feed-params";

const NO_STORE = { "Cache-Control": "private, no-store" };

export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const since = new Date(sp.get("since") ?? "");
  if (Number.isNaN(since.getTime())) return jsonError("Invalid date", 400);
  const city = parseFeedCity(sp.get("city"));
  if (!city.ok) return jsonError("Invalid city", 400);
  const country = parseFeedCountry(sp.get("country"));
  if (!country.ok) return jsonError("Invalid country", 400);
  const month = parseFeedMonth(sp.get("month"));
  if (!month.ok) return jsonError("Invalid month", 400);

  const session = await getApiSession(req);
  const now = new Date().toISOString(); // taken before the query so nothing falls between two refreshes
  const trips = await getTripsSince(
    since,
    { city: city.city, country: country.country, month: month.month },
    {
      excludeOrganizerId: session?.user.id,
      viewer: session ? feedViewer(session.user) : undefined,
    },
  );
  return Response.json({ trips, now }, { headers: NO_STORE });
}
