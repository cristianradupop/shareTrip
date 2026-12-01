import { eq } from "drizzle-orm";
import { db } from "@/db/client";
import { identityVerifications } from "@/db/schema";
import { jsonError, requireApiUser } from "@/lib/api-auth";
import { signIdDocumentUrl } from "@/lib/storage";

/** A short-lived signed URL of the caller's own document image. The user id always comes from the session. */
export async function GET(req: Request) {
  const guard = await requireApiUser(req);
  if (!guard.ok) return guard.response;

  const [row] = await db
    .select({ imagePath: identityVerifications.imagePath })
    .from(identityVerifications)
    .where(eq(identityVerifications.userId, guard.user.id))
    .limit(1);
  if (!row) return jsonError("No document", 404);

  const url = await signIdDocumentUrl(row.imagePath);
  if (!url) return jsonError("Could not load the document", 500);
  return Response.json({ url }, { headers: { "Cache-Control": "private, no-store" } });
}
