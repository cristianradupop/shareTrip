import { getContactMessagesPage } from "@/data/contact";
import { requireApiAdmin } from "@/lib/api-auth";
import { parsePaging } from "@/shared/pagination";

export async function GET(req: Request) {
  const guard = await requireApiAdmin(req);
  if (!guard.ok) return guard.response;
  const params = new URL(req.url).searchParams;
  return Response.json(await getContactMessagesPage(parsePaging(params.get("page"), params.get("size"))));
}
