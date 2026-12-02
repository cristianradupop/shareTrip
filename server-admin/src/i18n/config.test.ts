import { describe, expect, it } from "vitest";
import {
  DEFAULT_LOCALE,
  INTL_LOCALE,
  LOCALES,
  LOCALE_COOKIE,
  LOCALE_COOKIE_MAX_AGE,
  isLocale,
  languageItemLabel,
  localeCookie,
  negotiateLocale,
  resolveLocale,
} from "./config";

describe("constants", () => {
  it("lists the 7 locales, en default, with an Intl tag each", () => {
    expect([...LOCALES]).toEqual(["en", "ro", "fr", "de", "zh", "da", "ru"]);
    expect(DEFAULT_LOCALE).toBe("en");
    expect(LOCALE_COOKIE).toBe("NEXT_LOCALE");
    expect(LOCALE_COOKIE_MAX_AGE).toBe(31_536_000);
    expect(INTL_LOCALE.de).toBe("de-DE");
    expect(INTL_LOCALE.zh).toBe("zh-CN");
  });
});

describe("isLocale", () => {
  it("accepts the 7 codes only", () => {
    expect(isLocale("ro")).toBe(true);
    expect(isLocale("xx")).toBe(false);
    expect(isLocale("EN")).toBe(false);
    expect(isLocale(undefined)).toBe(false);
  });
});

describe("negotiateLocale", () => {
  it("maps zh-TW, zh-HK and any zh-* to zh", () => {
    expect(negotiateLocale("zh-TW")).toBe("zh");
    expect(negotiateLocale("zh-HK,en;q=0.5")).toBe("zh");
    expect(negotiateLocale("zh-Hant-CN")).toBe("zh");
    expect(negotiateLocale("zh")).toBe("zh");
  });
  it("honours q-weights", () => {
    expect(negotiateLocale("en;q=0.5,de;q=0.9")).toBe("de");
    expect(negotiateLocale("fr;q=0.2, ru;q=0.8, ro;q=0.4")).toBe("ru");
  });
  it("matches on the primary subtag", () => {
    expect(negotiateLocale("fr-CA,de;q=0.9")).toBe("fr");
  });
  it("skips unsupported languages and takes the next supported one", () => {
    expect(negotiateLocale("ja,es;q=0.9,da;q=0.8")).toBe("da");
  });
  it("falls back to en for null, empty, garbage or no match", () => {
    expect(negotiateLocale(null)).toBe("en");
    expect(negotiateLocale("")).toBe("en");
    expect(negotiateLocale(";;;,,q=")).toBe("en");
    expect(negotiateLocale("ja,es")).toBe("en");
  });
});

describe("resolveLocale", () => {
  it("a valid cookie beats the header", () => {
    expect(resolveLocale("ro", "de")).toBe("ro");
  });
  it("an unknown cookie falls back to detection", () => {
    expect(resolveLocale("xx", "de")).toBe("de");
  });
  it("no cookie uses the header, then en", () => {
    expect(resolveLocale(undefined, "fr-FR")).toBe("fr");
    expect(resolveLocale(undefined, null)).toBe("en");
  });
});

describe("localeCookie", () => {
  it("sets name, path, one-year max-age and SameSite=Lax, without Secure", () => {
    const c = localeCookie("de", false);
    expect(c).toContain("NEXT_LOCALE=de");
    expect(c).toMatch(/path=\//i);
    expect(c).toMatch(/max-age=31536000/i);
    expect(c).toMatch(/samesite=lax/i);
    expect(c).not.toMatch(/secure/i);
  });
  it("adds Secure when asked", () => {
    expect(localeCookie("ru", true)).toMatch(/;\s*secure/i);
  });
});

describe("languageItemLabel", () => {
  it("reads '<CODE> — <native name>'", () => {
    expect(languageItemLabel("de")).toBe("DE — Deutsch");
    expect(languageItemLabel("zh")).toBe("ZH — 中文");
    expect(languageItemLabel("ru")).toBe("RU — Русский");
  });
  it("covers every locale", () => {
    for (const l of LOCALES) expect(languageItemLabel(l)).toMatch(new RegExp(`^${l.toUpperCase()} — .+`));
  });
});
