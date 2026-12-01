import { getOrganizerPage } from "@/data/ratings";
import { jsonError } from "@/lib/api-auth";
import { parsePaging } from "@/shared/pagination";

type Ctx = { params: Promise<{ id: string }> };

const ID_PATTERN = /^[A-Za-z0-9-]{1,64}$/;

/** Public organizer page: name, rating summary and one page of reviews. No email, no session needed. */
export async function GET(req: Request, ctx: Ctx) {
  const { id } = await ctx.params;
  if (!ID_PATTERN.test(id)) return jsonError("Organizer not found", 404);

  const params = new URL(req.url).searchParams;
  const page = await getOrganizerPage(id, parsePaging(params.get("page"), params.get("size")));
  if (!page) return jsonError("Organizer not found", 404);
  return Response.json(page);
}
