import { z } from "zod";
import { deleteRating } from "@/data/ratings";
import { checkSameOrigin, jsonError, requireApiAdmin } from "@/lib/api-auth";

type Ctx = { params: Promise<{ id: string }> };

export async function DELETE(req: Request, ctx: Ctx) {
  const crossOrigin = checkSameOrigin(req);
  if (crossOrigin) return crossOrigin;
  const guard = await requireApiAdmin(req);
  if (!guard.ok) return guard.response;
  const { id } = await ctx.params;
  if (!z.uuid().safeParse(id).success) return jsonError("Rating not found", 404);

  const actor = { id: guard.user.id, name: guard.user.name, role: "admin" as const };
  if (!(await deleteRating(id, actor))) return jsonError("Rating not found", 404);
  return Response.json({ ok: true });
}
