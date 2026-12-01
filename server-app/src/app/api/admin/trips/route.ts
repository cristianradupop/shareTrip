import { listAllTrips } from "@/data/admin";
import { requireApiAdmin } from "@/lib/api-auth";
import { parsePaging } from "@/shared/pagination";
import { parseSort } from "@/shared/sort";

const STATUSES = ["active", "full", "cancelled"] as const;

export async function GET(req: Request) {
  const guard = await requireApiAdmin(req);
  if (!guard.ok) return guard.response;

  const sp = new URL(req.url).searchParams;
  const { page, size } = parsePaging(sp.get("page"), sp.get("size"));
  const q = sp.get("q")?.slice(0, 100) || undefined;
  const status = STATUSES.find((s) => s === sp.get("status"));
  return Response.json(await listAllTrips({ q, status, page, size, sort: parseSort(sp.get("sort")) }), { headers: { "Cache-Control": "private, no-store" } });
}
