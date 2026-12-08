import { sql } from "drizzle-orm";
import { db } from "@/db/client";
import { errorSummary } from "@/lib/safe-error";

const TIMEOUT_MS = 3000;
const NO_STORE = { "Cache-Control": "no-store" };

/**
 * Readiness: answers 200 only when the database answers `select 1` within 3 s, else 503.
 * `/api/health` stays a pure liveness check (the e2e smoke runs without a database); the post-deploy smoke calls this one.
 * The body never carries the error text (it can name hosts or users).
 */
export async function GET() {
  try {
    await Promise.race([
      db.execute(sql`select 1`),
      new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), TIMEOUT_MS)),
    ]);
    return Response.json({ status: "ok", db: "up" }, { headers: NO_STORE });
  } catch (error) {
    console.error("health: database check failed", errorSummary(error));
    return Response.json({ status: "degraded", db: "down" }, { status: 503, headers: NO_STORE });
  }
}
