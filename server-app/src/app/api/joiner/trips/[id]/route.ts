import { z } from "zod";
import { getJoinerTripDetail } from "@/data/trips";
import { jsonError, requireApiUser } from "@/lib/api-auth";
import type { JoinerTripDetailResponse } from "@/shared/types";

type Ctx = { params: Promise<{ id: string }> };

// The caller must have a request or a membership for the trip; the check is in the query.
export async function GET(req: Request, ctx: Ctx) {
  const guard = await requireApiUser(req);
  if (!guard.ok) return guard.response;

  // A malformed id is treated like an unknown one (Postgres would throw on a bad uuid).
  const { id } = await ctx.params;
  if (!z.guid().safeParse(id).success) return jsonError("Trip not found", 404);

  const trip = await getJoinerTripDetail(id, guard.user.id);
  if (!trip) return jsonError("Trip not found", 404);

  const body: JoinerTripDetailResponse = { trip };
  return Response.json(body, { headers: { "Cache-Control": "private, no-store" } });
}
