import { listEvents } from "@/data/audit";
import { jsonError, requireApiAdmin } from "@/lib/api-auth";
import { parsePaging } from "@/shared/pagination";
import { parseSort } from "@/shared/sort";

const VIEWS = ["account", "activity", "audit"] as const;

export async function GET(req: Request) {
  const guard = await requireApiAdmin(req);
  if (!guard.ok) return guard.response;

  const sp = new URL(req.url).searchParams;
  const view = VIEWS.find((v) => v === sp.get("view"));
  if (!view) return jsonError("Unknown view", 400);
  return Response.json(await listEvents(view, { ...parsePaging(sp.get("page"), sp.get("size")), sort: parseSort(sp.get("sort")) }), { headers: { "Cache-Control": "private, no-store" } });
}
