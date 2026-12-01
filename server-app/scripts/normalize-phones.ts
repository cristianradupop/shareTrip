// Rewrites stored phone numbers to the +<digits> rule and logs a system audit event per account. Pass --dry-run to only report. Run once after this release; safe to repeat.
import { and, eq } from "drizzle-orm";
import { db } from "@/db/client";
import { user } from "@/db/schema";
import { accountSubject, buildEvent, recordEvent, SYSTEM_ACTOR } from "@/lib/audit";
import { planPhoneFixes } from "@/lib/phone";
import { errorSummary } from "@/lib/safe-error";

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  console.log(dryRun ? "Mode: dry run (no writes)" : "Mode: write");

  const rows = await db
    .select({ id: user.id, name: user.name, email: user.email, phone: user.phone })
    .from(user);
  const { changes, unfixable } = planPhoneFixes(rows);
  const applied: string[] = [];

  if (!dryRun) {
    for (const change of changes) {
      const u = rows.find((r) => r.id === change.id);
      if (!u) continue;
      await db.transaction(async (tx) => {
        const updated = await tx
          .update(user)
          .set({ phone: change.to })
          .where(and(eq(user.id, change.id), eq(user.phone, change.from)))
          .returning({ id: user.id });
        if (updated.length === 0) return;
        await recordEvent(
          tx,
          buildEvent("account.edited", SYSTEM_ACTOR, accountSubject(u), { changedFields: ["phone"] }),
        );
        applied.push(change.id);
      });
    }
  }

  console.log(`Accounts checked: ${rows.length}`);
  console.log(`Fixable: ${changes.length}, changed: ${applied.length}, unfixable: ${unfixable.length}`);
  console.log(`Changed ids: ${applied.join(", ") || "none"}`);
  console.log(`Fixable ids: ${changes.map((c) => c.id).join(", ") || "none"}`);
  console.log(`Unfixable ids: ${unfixable.join(", ") || "none"}`);
  process.exit(0);
}

main().catch((e) => {
  // Never print the error itself: a Drizzle error message embeds the query params (phone numbers).
  console.error("normalize-phones failed", errorSummary(e));
  process.exit(1);
});
