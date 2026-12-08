import { describe, expect, it, vi } from "vitest";
import {
  baseLanguage,
  getBrowserTranslation,
  googleTranslateUrl,
  offerFor,
  pickSource,
  planFor,
  sharedTranslator,
  translatePreservingLines,
} from "./browser-translate";

const detector = (results: { detectedLanguage: string; confidence: number }[]) => ({
  availability: vi.fn(async () => "available"),
  create: vi.fn(async () => ({ detect: vi.fn(async () => results) })),
});
const translator = (availability: string) => ({
  availability: vi.fn(async () => availability),
  create: vi.fn(),
});

describe("getBrowserTranslation", () => {
  it("is null without the browser APIs", () => {
    expect(getBrowserTranslation({})).toBeNull();
    expect(getBrowserTranslation({ Translator: {} })).toBeNull();
    expect(getBrowserTranslation(undefined)).toBeNull();
  });
  it("returns both APIs when present", () => {
    const g = { Translator: translator("available"), LanguageDetector: detector([]) };
    expect(getBrowserTranslation(g)).toEqual({ translator: g.Translator, detector: g.LanguageDetector });
  });
});

describe("baseLanguage", () => {
  it.each([
    ["en-US", "en"],
    ["ro-RO", "ro"],
    ["zh-Hans", "zh"],
    ["zh-TW", "zh"],
    ["DE", "de"],
  ])("%s → %s", (tag, base) => expect(baseLanguage(tag)).toBe(base));
});

describe("pickSource", () => {
  it("returns the source when the top result is confident and differs from the UI", () => {
    expect(pickSource([{ detectedLanguage: "ro", confidence: 0.9 }], "en-US")).toBe("ro");
  });
  it("is null for the UI language, including region variants", () => {
    expect(pickSource([{ detectedLanguage: "ro", confidence: 0.9 }], "ro-RO")).toBeNull();
    expect(pickSource([{ detectedLanguage: "zh-Hans", confidence: 0.9 }], "zh")).toBeNull();
  });
  it("is null when detection is not confident or empty", () => {
    expect(pickSource([{ detectedLanguage: "ro", confidence: 0.3 }], "en")).toBeNull();
    expect(pickSource([], "en")).toBeNull();
    expect(pickSource([{ detectedLanguage: "und", confidence: 0.99 }], "en")).toBeNull();
  });
});

describe("offerFor", () => {
  it("offers a translation when the pair is downloadable or available", async () => {
    const apis = { detector: detector([{ detectedLanguage: "ro", confidence: 0.8 }]), translator: translator("downloadable") };
    await expect(offerFor("Plaja, facem excursii, surf, tren", "en", apis)).resolves.toEqual({ source: "ro" });
    expect(apis.translator.availability).toHaveBeenCalledWith({ sourceLanguage: "ro", targetLanguage: "en" });
  });
  it.each(["available", "downloadable", "downloading"])("offers for pair state %s", async (state) => {
    const apis = { detector: detector([{ detectedLanguage: "ro", confidence: 0.5 }]), translator: translator(state) };
    await expect(offerFor("Plaja, facem excursii", "en", apis)).resolves.toEqual({ source: "ro" });
  });
  it("is null for an unknown pair state", async () => {
    const apis = { detector: detector([{ detectedLanguage: "ro", confidence: 0.8 }]), translator: translator("weird") };
    await expect(offerFor("Plaja, facem excursii", "en", apis)).resolves.toBeNull();
  });
  it("is null while the detector model is still downloadable (no user gesture on page load)", async () => {
    const d = detector([{ detectedLanguage: "ro", confidence: 0.9 }]);
    d.availability = vi.fn(async () => "downloadable");
    await expect(offerFor("text", "en", { detector: d, translator: translator("available") })).resolves.toBeNull();
    expect(d.create).not.toHaveBeenCalled();
  });
  it("creates one detector for many texts", async () => {
    const apis = { detector: detector([{ detectedLanguage: "ro", confidence: 0.9 }]), translator: translator("available") };
    await offerFor("unu", "en", apis);
    await offerFor("doi", "en", apis);
    expect(apis.detector.create).toHaveBeenCalledTimes(1);
  });
  it("is null when the pair is unavailable", async () => {
    const apis = { detector: detector([{ detectedLanguage: "ro", confidence: 0.8 }]), translator: translator("unavailable") };
    await expect(offerFor("Plaja, facem excursii", "en", apis)).resolves.toBeNull();
  });
  it("is null for empty text without calling the detector", async () => {
    const apis = { detector: detector([]), translator: translator("available") };
    await expect(offerFor("   ", "en", apis)).resolves.toBeNull();
    expect(apis.detector.create).not.toHaveBeenCalled();
  });
  it("is null when the detector itself is unavailable", async () => {
    const d = detector([{ detectedLanguage: "ro", confidence: 0.9 }]);
    d.availability = vi.fn(async () => "unavailable");
    await expect(offerFor("text", "en", { detector: d, translator: translator("available") })).resolves.toBeNull();
  });
  it("is null when the API throws", async () => {
    const d = detector([]);
    d.create = vi.fn(async () => {
      throw new Error("boom");
    });
    await expect(offerFor("text", "en", { detector: d, translator: translator("available") })).resolves.toBeNull();
  });
});

describe("translatePreservingLines", () => {
  it("keeps line breaks and blank lines and translates each non-empty line once", async () => {
    const t = vi.fn(async (s: string) => s.toUpperCase());
    await expect(translatePreservingLines("ab\n\ncd\nef", t)).resolves.toBe("AB\n\nCD\nEF");
    expect(t).toHaveBeenCalledTimes(3);
  });
});

describe("planFor (automatic translation on language pick)", () => {
  const ro = [{ detectedLanguage: "ro", confidence: 0.9 }];
  it("translates automatically when the pair's model is already on the device", async () => {
    await expect(planFor("Plaja, facem excursii", "en", { detector: detector(ro), translator: translator("available") })).resolves.toEqual({ mode: "auto", source: "ro" });
  });
  it.each(["downloadable", "downloading"])("offers a button when the pair is %s (a download needs a click)", async (state) => {
    await expect(planFor("Plaja, facem excursii", "en", { detector: detector(ro), translator: translator(state) })).resolves.toEqual({ mode: "button", source: "ro" });
  });
  it.each(["downloadable", "downloading"])("offers a button with an unknown source while the detector is %s", async (state) => {
    const d = detector(ro);
    d.availability = vi.fn(async () => state);
    await expect(planFor("Plaja", "en", { detector: d, translator: translator("available") })).resolves.toEqual({ mode: "button", source: null });
    expect(d.create).not.toHaveBeenCalled();
  });
  it("does nothing for the UI language, an unavailable pair, empty text or an API error", async () => {
    await expect(planFor("Plaja", "ro-RO", { detector: detector(ro), translator: translator("available") })).resolves.toBeNull();
    await expect(planFor("Plaja", "en", { detector: detector(ro), translator: translator("unavailable") })).resolves.toBeNull();
    await expect(planFor("  ", "en", { detector: detector(ro), translator: translator("available") })).resolves.toBeNull();
    const d = detector(ro);
    d.availability = vi.fn(async () => {
      throw new Error("boom");
    });
    await expect(planFor("Plaja", "en", { detector: d, translator: translator("available") })).resolves.toBeNull();
  });
});

describe("sharedTranslator", () => {
  it("creates one translator per language pair and retries after a failure", async () => {
    const api = { availability: vi.fn(), create: vi.fn(async () => ({ translate: async (s: string) => s })) };
    await sharedTranslator(api, "xx", "en");
    await sharedTranslator(api, "xx", "en");
    await sharedTranslator(api, "xx", "fr");
    expect(api.create).toHaveBeenCalledTimes(2);
    const failing = { availability: vi.fn(), create: vi.fn().mockRejectedValueOnce(new Error("no")).mockResolvedValue({ translate: async (s: string) => s }) };
    await expect(sharedTranslator(failing, "yy", "en")).rejects.toThrow();
    await Promise.resolve();
    await expect(sharedTranslator(failing, "yy", "en")).resolves.toBeDefined();
  });
});

describe("googleTranslateUrl", () => {
  it("builds the exact URL for a simple text", () => {
    expect(googleTranslateUrl("Hello", "en")).toBe("https://translate.google.com/?sl=auto&tl=en&op=translate&text=Hello");
  });
  it("maps zh to zh-CN", () => {
    expect(new URL(googleTranslateUrl("x", "zh")).searchParams.get("tl")).toBe("zh-CN");
  });
  it.each(["ro", "fr", "de", "da", "ru"])("passes %s through as the target", (loc) => {
    expect(new URL(googleTranslateUrl("x", loc)).searchParams.get("tl")).toBe(loc);
  });
  it.each([
    ["zh-Hans", "zh-CN"],
    ["en-US", "en"],
  ])("reduces %s to its base language first (tl=%s)", (loc, tl) => {
    expect(new URL(googleTranslateUrl("x", loc)).searchParams.get("tl")).toBe(tl);
  });
  it("percent-encodes reserved characters, spaces as %20, and non-ASCII letters", () => {
    const url = googleTranslateUrl('a "b" & c #d\ne ț ă', "en");
    const query = url.slice(url.indexOf("text=") + 5);
    expect(query).toBe(encodeURIComponent('a "b" & c #d\ne ț ă'));
    expect(query).toContain("%20");
    expect(query).not.toContain("+");
    for (const raw of ['"', "&", "#", "\n", " ", "ț", "ă"]) expect(query).not.toContain(raw);
  });
  it("round-trips the text and has exactly four params", () => {
    const input = 'Plajă & "surf" #1\nZi 2: ținut';
    const params = new URL(googleTranslateUrl(input, "ro")).searchParams;
    expect(params.get("text")).toBe(input);
    expect([...params.keys()]).toEqual(["sl", "tl", "op", "text"]);
  });
});

describe("detectSourceOnClick", () => {
  it("returns the source, or null for the UI language and low confidence", async () => {
    const { detectSourceOnClick } = await import("./browser-translate");
    const mk = (r: { detectedLanguage: string; confidence: number }[]) => ({ detector: detector(r), translator: translator("available") });
    await expect(detectSourceOnClick("x", "en", mk([{ detectedLanguage: "ro", confidence: 0.9 }]))).resolves.toBe("ro");
    await expect(detectSourceOnClick("x", "ro", mk([{ detectedLanguage: "ro", confidence: 0.9 }]))).resolves.toBeNull();
    await expect(detectSourceOnClick("x", "en", mk([{ detectedLanguage: "ro", confidence: 0.2 }]))).resolves.toBeNull();
  });
  it("planFor is null when the detector is unavailable", async () => {
    const d = detector([{ detectedLanguage: "ro", confidence: 0.9 }]);
    d.availability = vi.fn(async () => "unavailable");
    await expect(planFor("text", "en", { detector: d, translator: translator("available") })).resolves.toBeNull();
  });
});
