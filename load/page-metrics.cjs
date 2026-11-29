// Page load metrics in a real browser (specs/load-test-72k/test-plan.md, section 2).
// Lighthouse-like conditions with Playwright's bundled Chromium: "Slow 4G" network + 4x CPU slowdown,
// a fresh browser context per run (cold cache), median of RUNS runs per page.
// Collects TTFB, FCP, LCP, CLS, total transferred KB, image KB (incl. /_next/image), and the HTML document
// size on the wire (htmlKB) and decoded (htmlRawKB).
//
//   node load/page-metrics.cjs                   # BASE=http://localhost:3000, RUNS=5, user = load/sessions.json[0]
//   RUNS=3 USER_INDEX=12 node load/page-metrics.cjs
//   LABEL=during-base node load/page-metrics.cjs # run while k6 PROFILE=base is holding 300 users
//
// Writes load/results/pages-<label>-<timestamp>.json and prints a table.
const { createRequire } = require("module");
const path = require("path");
const fs = require("fs");
const req = createRequire(path.join(__dirname, "..", "package.json"));
const { chromium } = req("@playwright/test");

const BASE = process.env.BASE || "http://localhost:3000";
const RUNS = Number(process.env.RUNS || 5);
const LABEL = process.env.LABEL || "idle";
const sessions = JSON.parse(fs.readFileSync(path.join(__dirname, "sessions.json"), "utf8"));
const user = sessions[Number(process.env.USER_INDEX || 0)];
const [cookieName, cookieValue] = user.cookie.split(/=(.*)/s);
const CONSENT_DENIED = "1.denied"; // formatConsent(false) in server-app/src/shared/analytics.ts

const PAGES = [
  { path: "/", signedIn: false },
  { path: "/joiner", signedIn: true },
  { path: "/joiner/trips", signedIn: true },
  { path: "/joiner/requests", signedIn: true },
  { path: "/organizer", signedIn: true },
  { path: "/organizer/trips", signedIn: true },
  { path: "/joiner/messages", signedIn: true },
];
// Lighthouse "Slow 4G": 150 ms RTT, 1.6 Mbps down, 750 Kbps up.
const NETWORK = { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 };

const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };

async function measure(browser, page) {
  const ctx = await browser.newContext({ viewport: { width: 1350, height: 940 }, timezoneId: "Europe/Bucharest" });
  if (page.signedIn) await ctx.addCookies([{ name: cookieName, value: cookieValue, domain: new URL(BASE).hostname, path: "/", httpOnly: true, sameSite: "Lax" }]);
  // Answer the consent banner up front (declined) so it is not the LCP element and sends no analytics.
  await ctx.addCookies([{ name: "tt_consent", value: CONSENT_DENIED, domain: new URL(BASE).hostname, path: "/", sameSite: "Lax" }]);
  await ctx.addInitScript(() => {
    window.__m = { lcp: 0, cls: 0, fcp: 0 };
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__m.lcp = e.startTime; }).observe({ type: "largest-contentful-paint", buffered: true });
    new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__m.cls += e.value; }).observe({ type: "layout-shift", buffered: true });
    new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.name === "first-contentful-paint") window.__m.fcp = e.startTime; }).observe({ type: "paint", buffered: true });
  });
  const p = await ctx.newPage();
  const cdp = await ctx.newCDPSession(p);
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", NETWORK);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  let total = 0, images = 0;
  cdp.on("Network.loadingFinished", (e) => { total += e.encodedDataLength; });
  const imageIds = new Set();
  let docId = null, htmlBytes = 0;
  cdp.on("Network.responseReceived", (e) => {
    if (e.type === "Image") imageIds.add(e.requestId);
    if (e.type === "Document" && docId === null) docId = e.requestId;
  });
  cdp.on("Network.loadingFinished", (e) => {
    if (imageIds.has(e.requestId)) images += e.encodedDataLength;
    if (e.requestId === docId) htmlBytes = e.encodedDataLength;
  });

  const t0 = Date.now();
  const res = await p.goto(`${BASE}${page.path}`, { waitUntil: "load", timeout: 120_000 });
  const htmlRaw = (await res.body()).length;
  await p.waitForTimeout(1500); // let LCP and late images settle
  const nav = await p.evaluate(() => {
    const n = performance.getEntriesByType("navigation")[0];
    return { ttfb: n.responseStart, domContentLoaded: n.domContentLoadedEventEnd, load: n.loadEventEnd, m: window.__m };
  });
  const result = {
    status: res.status(), finalUrl: p.url().replace(BASE, ""),
    ttfb: Math.round(nav.ttfb), fcp: Math.round(nav.m.fcp), lcp: Math.round(nav.m.lcp), cls: Number(nav.m.cls.toFixed(3)),
    load: Math.round(nav.load), wall: Date.now() - t0, totalKB: Math.round(total / 1024), imageKB: Math.round(images / 1024),
    htmlKB: Math.round(htmlBytes / 1024), htmlRawKB: Math.round(htmlRaw / 1024),
  };
  await ctx.close();
  return result;
}

(async () => {
  const browser = await chromium.launch();
  const out = [];
  for (const page of PAGES) {
    const runs = [];
    for (let i = 0; i < RUNS; i++) runs.push(await measure(browser, page));
    const med = Object.fromEntries(["ttfb", "fcp", "lcp", "cls", "load", "totalKB", "imageKB", "htmlKB", "htmlRawKB"].map((k) => [k, median(runs.map((r) => r[k]))]));
    out.push({ page: page.path, signedIn: page.signedIn, status: runs[0].status, finalUrl: runs[0].finalUrl, median: med, runs });
    console.log(`${page.path.padEnd(18)} ${String(runs[0].status).padEnd(4)} TTFB ${String(med.ttfb).padStart(5)} ms  FCP ${String(med.fcp).padStart(5)} ms  LCP ${String(med.lcp).padStart(5)} ms  CLS ${med.cls}  total ${String(med.totalKB).padStart(5)} KB  images ${String(med.imageKB).padStart(5)} KB  html ${String(med.htmlKB).padStart(5)} KB (raw ${String(med.htmlRawKB).padStart(5)} KB)`);
  }
  await browser.close();
  fs.mkdirSync(path.join(__dirname, "results"), { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const file = path.join(__dirname, "results", `pages-${LABEL}-${stamp}.json`);
  fs.writeFileSync(file, JSON.stringify({ base: BASE, runs: RUNS, label: LABEL, user: user.username, network: "Slow 4G", cpu: "4x", pages: out }, null, 1));
  console.log(`\nSaved ${path.relative(process.cwd(), file)}`);
})();
