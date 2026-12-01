import { z } from "zod";
import { createRating, loadRatingContext } from "@/data/ratings";
import { checkSameOrigin, jsonError, readJson, requireApiUser, requireJson } from "@/lib/api-auth";
import { checkCanRate } from "@/lib/rating-rules";
import { ratingSchema } from "@/lib/validators";

type Ctx = { params: Promise<{ id: string }> };

const today = () => new Date().toISOString().slice(0, 10);

/** Rates the organizer of a finished trip. The reviewer is always the session user. */
export async function POST(req: Request, ctx: Ctx) {
  const crossOrigin = checkSameOrigin(req);
  if (crossOrigin) return crossOrigin;
  const guard = await requireApiUser(req);
  if (!guard.ok) return guard.response;
  const wrongType = requireJson(req);
  if (wrongType) return wrongType;
  const { id } = await ctx.params;
  if (!z.uuid().safeParse(id).success) return jsonError("Trip not found", 404);

  const parsed = ratingSchema.safeParse(await readJson(req));
  if (!parsed.success) return jsonError(parsed.error.issues[0]?.message ?? "Invalid rating", 400);

  const trip = await loadRatingContext(id, guard.user.id);
  if (!trip) return jsonError("Trip not found", 404);
  const verdict = checkCanRate(trip, guard.user.id, today());
  if (!verdict.ok) return jsonError(verdict.error, verdict.status);

  const actor = { id: guard.user.id, name: guard.user.name, role: "user" as const };
  const created = await createRating(id, guard.user.id, { stars: parsed.data.stars, comment: parsed.data.comment ?? null }, actor);
  if (!created.ok) return jsonError(created.error, created.status);
  return Response.json({ ok: true, rating: created.rating }, { status: 201 });
}
