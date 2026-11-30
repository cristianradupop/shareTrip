// Runs the real OCR + document check on the committed demo documents against the account name
// Maria Popescu. No database, no storage, no .env.local needed.
// Run from server-app/: pnpm exec tsx --conditions=react-server scripts/ocr-specimens.ts
import { readFile } from "node:fs/promises";
import path from "node:path";

const EXPECTED: Record<string, string> = { valid: "valid", expired: "expired", "name-mismatch": "name_mismatch" };

async function main() {
  const { checkIdDocument } = await import("../src/lib/identity-check");
  const today = new Date().toISOString().slice(0, 10);
  let failed = 0;
  for (const [name, expected] of Object.entries(EXPECTED)) {
    const bytes = await readFile(path.join(process.cwd(), "demo-ids", `${name}.png`));
    const file = new File([new Uint8Array(bytes)], `${name}.png`, { type: "image/png" });
    const result = await checkIdDocument(file, { firstName: "Maria", lastName: "Popescu" }, today);
    const verdict = result.ok ? "valid" : result.code;
    if (verdict !== expected) failed++;
    console.log(`${name}.png: ${verdict}${verdict === expected ? "" : ` (expected ${expected})`}`);
  }
  // The passport path is rendered on the fly (no committed image).
  const { launchRenderer, renderSpecimenPng } = await import("./identity/render");
  const browser = await launchRenderer();
  try {
    const png = await renderSpecimenPng(browser, {
      kind: "passport",
      surname: "Popescu",
      givenNames: "Maria",
      documentNumber: "XZ1234567",
      birthDate: "1990-05-14",
      sex: "F",
      expiresOn: "2031-12-31",
    });
    const file = new File([new Uint8Array(png)], "passport.png", { type: "image/png" });
    const result = await checkIdDocument(file, { firstName: "Maria", lastName: "Popescu" }, today);
    const verdict = result.ok ? "valid" : result.code;
    if (verdict !== "valid") failed++;
    console.log(`passport (rendered): ${verdict}${verdict === "valid" ? "" : " (expected valid)"}`);
  } finally {
    await browser.close();
  }
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
