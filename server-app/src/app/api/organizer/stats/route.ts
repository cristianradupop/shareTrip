import { getOrganizerNextTrip, getOrganizerStats } from "@/data/trips";
import { requireApiUser } from "@/lib/api-auth";

export async function GET(req: Request) {
  const guard = await requireApiUser(req);
  if (!guard.ok) return guard.response;
  const [stats, nextTrip] = await Promise.all([getOrganizerStats(guard.user.id), getOrganizerNextTrip(guard.user.id)]);
  return Response.json({ stats, nextTrip });
}
