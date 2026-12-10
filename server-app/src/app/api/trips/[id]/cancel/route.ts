import { z } from "zod";
import { cancelOrganizerTrip } from "@/data/trips";
import { checkSameOrigin, jsonError, requireApiUser } from "@/lib/api-auth";

type Ctx = { params: Promise<{ id: string }> };

/**
 * The organizer cancels one of their upcoming trips (no body). Pending requests are declined; members, chat and history
 * stay. Other people's trips (admins included) are simply not found.
 */
export async function POST(req: Request, ctx: Ctx) {
  const crossOrigin = checkSameOrigin(req);
  if (crossOrigin) return crossOrigin;
  const guard = await requireApiUser(req);
  if (!guard.ok) return guard.response;
  const { id } = await ctx.params;
  if (!z.uuid().safeParse(id).success) return jsonError("Trip not found", 404);

  const actor = { id: guard.user.id, name: guard.user.name, role: "user" as const };
  const result = await cancelOrganizerTrip(id, guard.user.id, actor);
  if (result === "not_found") return jsonError("Trip not found", 404);
  if (result === "not_cancellable") return jsonError("Cancelled or past trips cannot be cancelled", 409);
  return Response.json({ ok: true });
}
