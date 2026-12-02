// On-device translation of user-written text with the browser's built-in Translator and LanguageDetector
// APIs (desktop Chrome). Pure: the API objects are passed in, so tests use fakes. Nothing is sent to a server.

export type Availability = "unavailable" | "downloadable" | "downloading" | "available";

type Monitor = { addEventListener(type: "downloadprogress", listener: (e: { loaded: number }) => void): void };

export type DetectorApi = {
  availability(): Promise<Availability | string>;
  create(): Promise<{ detect(text: string): Promise<{ detectedLanguage: string; confidence: number }[]> }>;
};

export type TranslatorApi = {
  availability(opts: { sourceLanguage: string; targetLanguage: string }): Promise<Availability | string>;
  create(opts: {
    sourceLanguage: string;
    targetLanguage: string;
    monitor?: (m: Monitor) => void;
  }): Promise<{ translate(text: string): Promise<string>; destroy?(): void }>;
};

export type BrowserTranslation = { detector: DetectorApi; translator: TranslatorApi };

/** Feature detection: both APIs must exist (Safari, Firefox, mobile and Playwright's Chromium have neither). */
export function getBrowserTranslation(g: unknown): BrowserTranslation | null {
  if (!g || typeof g !== "object") return null;
  const { Translator, LanguageDetector } = g as { Translator?: TranslatorApi; LanguageDetector?: DetectorApi };
  if (!Translator || !LanguageDetector) return null;
  if (typeof Translator.availability !== "function" || typeof LanguageDetector.create !== "function") return null;
  return { translator: Translator, detector: LanguageDetector };
}

/** "zh-Hans", "en-US" → "zh", "en". */
export function baseLanguage(tag: string): string {
  return tag.split(/[-_]/)[0].toLowerCase();
}

/** The description's language, only when detection is confident and it differs from the UI language. */
export function pickSource(
  results: { detectedLanguage: string; confidence: number }[],
  uiLocale: string,
  minConfidence = 0.5,
): string | null {
  const top = results[0];
  if (!top || top.confidence < minConfidence || top.detectedLanguage === "und") return null;
  const source = baseLanguage(top.detectedLanguage);
  return source === baseLanguage(uiLocale) ? null : source;
}

const OFFERABLE = new Set(["available", "downloadable", "downloading"]);

// One detector per API object for the whole page (a feed shows many cards); reset if creating it failed.
const detectors = new WeakMap<DetectorApi, ReturnType<DetectorApi["create"]>>();
function sharedDetector(api: DetectorApi) {
  let p = detectors.get(api);
  if (!p) {
    p = api.create();
    detectors.set(api, p);
    p.catch(() => detectors.delete(api));
  }
  return p;
}

/**
 * Whether to show a Translate button for this text; any API error means "no button".
 * The detector must already be "available": creating it while its model still downloads needs a user
 * gesture, which a page load doesn't have (known limit: a fresh Chrome profile shows no button at first).
 */
export async function offerFor(text: string, uiLocale: string, apis: BrowserTranslation): Promise<{ source: string } | null> {
  if (!text.trim()) return null;
  try {
    if ((await apis.detector.availability()) !== "available") return null;
    const detector = await sharedDetector(apis.detector);
    const source = pickSource(await detector.detect(text), uiLocale);
    if (!source) return null;
    const pair = await apis.translator.availability({ sourceLanguage: source, targetLanguage: baseLanguage(uiLocale) });
    return OFFERABLE.has(pair) ? { source } : null;
  } catch {
    return null;
  }
}

/** Translates line by line so the trip page's `whitespace-pre-line` keeps its paragraphs. */
export async function translatePreservingLines(text: string, translate: (s: string) => Promise<string>): Promise<string> {
  const lines = text.split("\n");
  const out: string[] = [];
  for (const line of lines) out.push(line.trim() ? await translate(line) : line);
  return out.join("\n");
}
