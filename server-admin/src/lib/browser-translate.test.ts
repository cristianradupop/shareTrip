import { describe, expect, it, vi } from "vitest";
import { baseLanguage, getBrowserTranslation, offerFor, pickSource, translatePreservingLines } from "./browser-translate";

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
