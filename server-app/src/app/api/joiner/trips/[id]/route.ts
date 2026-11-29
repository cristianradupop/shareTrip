import { z } from "zod";
import { getJoinerTripDetail } from "@/data/trips";
import { jsonError, requireApiUser } from "@/lib/api-auth";

type Ctx = { params: Promise<{ id: string }> };

/** One trip the caller has requested or joined; 404 for anything else. */
export async function GET(req: Request, ctx: Ctx) {
  const guard = await requireApiUser(req);
  if (!guard.ok) return guard.response;
  const { id } = await ctx.params;
  if (!z.uuid().safeParse(id).success) return jsonError("Trip not found", 404);

  const trip = await getJoinerTripDetail(id, guard.user.id);
  if (!trip) return jsonError("Trip not found", 404);
  return Response.json({ trip }, { headers: { "Cache-Control": "private, no-store" } });
}
