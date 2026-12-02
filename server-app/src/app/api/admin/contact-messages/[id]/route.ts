import { z } from "zod";
import { deleteContactMessage } from "@/data/contact";
import { checkSameOrigin, jsonError, requireApiAdmin } from "@/lib/api-auth";

type Ctx = { params: Promise<{ id: string }> };

export async function DELETE(req: Request, ctx: Ctx) {
  const crossOrigin = checkSameOrigin(req);
  if (crossOrigin) return crossOrigin;
  const guard = await requireApiAdmin(req);
  if (!guard.ok) return guard.response;
  const { id } = await ctx.params;
  if (!z.uuid().safeParse(id).success) return jsonError("Message not found", 404);

  if (!(await deleteContactMessage(id))) return jsonError("Message not found", 404);
  return Response.json({ ok: true });
}
