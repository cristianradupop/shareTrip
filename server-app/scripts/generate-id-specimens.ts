// Writes the three committed demo documents in server-app/demo-ids/ (invented holder, no real data).
// Run: pnpm --filter server-app exec tsx scripts/generate-id-specimens.ts
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { launchRenderer, renderSpecimenPng } from "./identity/render";
import type { SpecimenInput } from "./identity/specimen-html";

const base: SpecimenInput = {
  kind: "id_card",
  surname: "Popescu",
  givenNames: "Maria",
  documentNumber: "XZ123456",
  birthDate: "1990-05-14",
  sex: "F",
  expiresOn: "2031-12-31",
};

const SPECIMENS: Record<string, SpecimenInput> = {
  valid: base,
  expired: { ...base, documentNumber: "XZ123457", expiresOn: "2020-06-30" },
  "name-mismatch": { ...base, documentNumber: "XZ123458", surname: "Ionescu", givenNames: "Elena" },
};

async function main() {
  const dir = path.join(process.cwd(), "demo-ids");
  await mkdir(dir, { recursive: true });
  const browser = await launchRenderer();
  try {
    for (const [name, input] of Object.entries(SPECIMENS)) {
      const png = await renderSpecimenPng(browser, input);
      await writeFile(path.join(dir, `${name}.png`), png);
      console.log(`demo-ids/${name}.png (${Math.round(png.length / 1024)} KB)`);
    }
  } finally {
    await browser.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
