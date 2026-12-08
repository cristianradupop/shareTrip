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

/** Google Translate page for a text, target = the UI language (Google writes Chinese as zh-CN). Opened only on a click. */
export function googleTranslateUrl(text: string, locale: string): string {
  const base = baseLanguage(locale);
  const target = base === "zh" ? "zh-CN" : base;
  return `https://translate.google.com/?sl=auto&tl=${encodeURIComponent(target)}&op=translate&text=${encodeURIComponent(text)}`;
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

export type TranslationPlan =
  /** The pair's model is on the device: translate right away, no click needed. */
  | { mode: "auto"; source: string }
  /** A model must download first (needs a click); `source` is null when the language is not known yet. */
  | { mode: "button"; source: string | null };

/**
 * What to do with this text on load. The detector is used only when its model is "available"; while it
 * still downloads, offer a button and detect on click (the click is the user gesture a download needs).
 */
export async function planFor(text: string, uiLocale: string, apis: BrowserTranslation): Promise<TranslationPlan | null> {
  if (!text.trim()) return null;
  try {
    const detectorState = await apis.detector.availability();
    if (detectorState === "downloadable" || detectorState === "downloading") return { mode: "button", source: null };
    if (detectorState !== "available") return null;
    const source = pickSource(await (await sharedDetector(apis.detector)).detect(text), uiLocale);
    if (!source) return null;
    const pair = await apis.translator.availability({ sourceLanguage: source, targetLanguage: baseLanguage(uiLocale) });
    if (pair === "available") return { mode: "auto", source };
    return pair === "downloadable" || pair === "downloading" ? { mode: "button", source } : null;
  } catch {
    return null;
  }
}

/** Detects the source on click (may download the detector); null when it is the UI language or unsure. */
export async function detectSourceOnClick(text: string, uiLocale: string, apis: BrowserTranslation): Promise<string | null> {
  return pickSource(await (await sharedDetector(apis.detector)).detect(text), uiLocale);
}

// One translator per language pair, reused by every description on the page; dropped if creation failed.
type TranslatorInstance = Awaited<ReturnType<TranslatorApi["create"]>>;
const translators = new Map<string, Promise<TranslatorInstance>>();
export function sharedTranslator(
  api: TranslatorApi,
  source: string,
  target: string,
  monitor?: Parameters<TranslatorApi["create"]>[0]["monitor"],
): Promise<TranslatorInstance> {
  const key = `${source}>${target}`;
  let p = translators.get(key);
  if (!p) {
    p = api.create({ sourceLanguage: source, targetLanguage: target, monitor });
    translators.set(key, p);
    p.catch(() => translators.delete(key));
  }
  return p;
}

/** Translates line by line so the trip page's `whitespace-pre-line` keeps its paragraphs. */
export async function translatePreservingLines(text: string, translate: (s: string) => Promise<string>): Promise<string> {
  const lines = text.split("\n");
  const out: string[] = [];
  for (const line of lines) out.push(line.trim() ? await translate(line) : line);
  return out.join("\n");
}
