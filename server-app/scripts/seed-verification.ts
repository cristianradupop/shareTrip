// Gives half of the existing non-admin accounts a verified demo document: a specimen image with the
// account's own name in the private bucket (seed/<userId>.png) and a verification row. Users that already
// have a verification are skipped, so it is safe to repeat. Needs IDENTITY_HASH_SECRET and the private bucket.
// Run once after the release: pnpm db:seed-verification  (add --dry-run to only report; the first line says the mode).
import { createHash } from "node:crypto";
import { db } from "@/db/client";
import { eq } from "drizzle-orm";
import { auditEvents, identityVerifications, user } from "@/db/schema";
import { upsertVerification } from "@/data/identity";
import { accountSubject, buildEvent, recordEvent, SYSTEM_ACTOR } from "@/lib/audit";
import { hashDocumentNumber } from "@/lib/id-hash";
import { pickSeedHalf } from "@/lib/identity-seed";
import { deleteIdDocument, uploadSeedIdDocument } from "@/lib/storage";
import { launchRenderer, renderSpecimenPng } from "./identity/render";
import { mrzText, type SpecimenInput } from "./identity/specimen-html";

const EXPIRES_ON = "2031-12-31";

// Postgres unique violation, as the driver reports it (directly or wrapped in a drizzle error).
const isUniqueViolation = (e: unknown) => ((e as { code?: string })?.code ?? (e as { cause?: { code?: string } })?.cause?.code) === "23505";

// Invented, stable across runs. Two letters then seven digits, with no letter/digit mixing, so the OCR reads it reliably.
const docNumber = (userId: string) =>
  `SD${String(createHash("sha1").update(userId).digest().readUInt32BE(0) % 10_000_000).padStart(7, "0")}`;

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  console.log(`Mode: ${dryRun ? "dry run" : "write"}`);

  const users = await db.select().from(user);
  const done = new Set((await db.select({ id: identityVerifications.userId }).from(identityVerifications)).map((r) => r.id));
  // Users who removed their document on purpose are not given one again.
  const removed = new Set(
    (await db.select({ id: auditEvents.subjectId }).from(auditEvents).where(eq(auditEvents.action, "account.id_removed"))).map((r) => r.id),
  );
  const byId = new Map(users.map((u) => [u.id, u]));
  const picks = pickSeedHalf(users).filter((p) => !done.has(p.id) && !removed.has(p.id));
  console.log(`${users.length} account(s), ${picks.length} to seed, ${done.size} already verified, ${removed.size} removed on purpose`);
  if (dryRun || picks.length === 0) return;

  const browser = await launchRenderer();
  let seeded = 0;
  try {
    for (const pick of picks) {
      const account = byId.get(pick.id);
      if (!account) continue;
      const surname = mrzText(account.lastName);
      const givenNames = mrzText(account.firstName);
      if (!surname || !givenNames) {
        console.log(`Skipped ${account.id}: the name has no letters usable in a document`);
        continue;
      }
      const specimen: SpecimenInput = {
        kind: pick.docType,
        surname,
        givenNames,
        documentNumber: docNumber(account.id),
        birthDate: "1990-05-14",
        sex: "X",
        expiresOn: EXPIRES_ON,
      };
      const uploaded = await uploadSeedIdDocument(account.id, await renderSpecimenPng(browser, specimen));
      if (!uploaded.ok) throw new Error(uploaded.error);
      const docHash = await hashDocumentNumber(pick.docType, "ROU", specimen.documentNumber);
      try {
        await db.transaction(async (tx) => {
          await upsertVerification(tx, {
            userId: account.id,
            docType: pick.docType,
            mrzFormat: pick.docType === "passport" ? "TD3" : "TD1",
            issuingCountry: "ROU",
            expiresOn: EXPIRES_ON,
            mrzSurname: surname,
            mrzGivenNames: givenNames,
            docHash,
            imagePath: uploaded.path,
          });
          await recordEvent(tx, buildEvent("account.id_verified", SYSTEM_ACTOR, accountSubject(account)));
        });
        seeded++;
      } catch (error) {
        if (!isUniqueViolation(error)) throw error;
        console.log(`Skipped ${account.id}: the document number is already used`);
        await deleteIdDocument(uploaded.path);
      }
    }
  } finally {
    await browser.close();
  }
  console.log(`Seeded ${seeded} verification(s)`);
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
