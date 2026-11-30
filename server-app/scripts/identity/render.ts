// Renders specimen HTML to a PNG with Playwright Chromium (a root dev dependency).
import { chromium, type Browser } from "@playwright/test";
import { renderSpecimenHtml, SPECIMEN_SIZE, type SpecimenInput } from "./specimen-html";

export async function launchRenderer(): Promise<Browser> {
  return chromium.launch();
}

export async function renderSpecimenPng(browser: Browser, input: SpecimenInput): Promise<Uint8Array> {
  const page = await browser.newPage({ viewport: SPECIMEN_SIZE });
  try {
    await page.setContent(renderSpecimenHtml(input));
    return await page.screenshot({ type: "png", clip: { x: 0, y: 0, ...SPECIMEN_SIZE } });
  } finally {
    await page.close();
  }
}
