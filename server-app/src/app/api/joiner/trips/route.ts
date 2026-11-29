import { getJoinerTrips, getSuggestedTrips } from "@/data/trips";
import { requireApiUser } from "@/lib/api-auth";
import { pageInfo, parsePaging, parseWhen } from "@/shared/paging";

export async function GET(req: Request) {
  const guard = await requireApiUser(req);
  if (!guard.ok) return guard.response;

  const sp = new URL(req.url).searchParams;
  const { page, limit } = parsePaging(sp);
  const when = parseWhen(sp.get("when"));
  const withSuggested = sp.get("suggested") === "1";

  const [{ trips, counts }, suggestedTrips] = await Promise.all([
    getJoinerTrips(guard.user.id, { when, page, limit }),
    withSuggested ? getSuggestedTrips(guard.user.id, 3) : Promise.resolve(undefined),
  ]);
  return Response.json(
    { trips, when, counts, ...pageInfo(counts[when], page, limit), ...(suggestedTrips ? { suggestedTrips } : {}) },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
