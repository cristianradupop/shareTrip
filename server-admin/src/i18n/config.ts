export const LOCALES = ["en", "ro", "fr", "de", "zh", "da", "ru"] as const;
export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = "en";
export const LOCALE_COOKIE = "NEXT_LOCALE";
export const LOCALE_COOKIE_MAX_AGE = 31_536_000;

export const LOCALE_LABELS: Record<Locale, { code: string; name: string }> = {
  en: { code: "EN", name: "English" },
  ro: { code: "RO", name: "Română" },
  fr: { code: "FR", name: "Français" },
  de: { code: "DE", name: "Deutsch" },
  zh: { code: "ZH", name: "中文" },
  da: { code: "DA", name: "Dansk" },
  ru: { code: "RU", name: "Русский" },
};

/** Menu item text: "DE — Deutsch". */
export function languageItemLabel(locale: Locale): string {
  const { code, name } = LOCALE_LABELS[locale];
  return `${code} — ${name}`;
}

// BCP-47 tags for Intl formatting (dates, numbers, money).
export const INTL_LOCALE: Record<Locale, string> = {
  en: "en-US",
  ro: "ro-RO",
  fr: "fr-FR",
  de: "de-DE",
  zh: "zh-CN",
  da: "da-DK",
  ru: "ru-RU",
};

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

/** Picks the best supported language from an Accept-Language header (q-weights, primary subtag); en when nothing matches. */
export function negotiateLocale(acceptLanguage: string | null): Locale {
  if (!acceptLanguage) return DEFAULT_LOCALE;
  const candidates: { locale: Locale; q: number; index: number }[] = [];
  acceptLanguage.split(",").forEach((part, index) => {
    const [tag, ...params] = part.trim().split(";");
    const primary = tag.trim().toLowerCase().split("-")[0];
    if (!isLocale(primary)) return;
    let q = 1;
    for (const param of params) {
      const m = /^\s*q\s*=\s*([0-9.]+)\s*$/i.exec(param);
      if (m) q = Number(m[1]);
    }
    if (Number.isNaN(q) || q <= 0) return;
    candidates.push({ locale: primary, q, index });
  });
  candidates.sort((a, b) => b.q - a.q || a.index - b.index);
  return candidates[0]?.locale ?? DEFAULT_LOCALE;
}

export function resolveLocale(cookie: string | undefined, acceptLanguage: string | null): Locale {
  return isLocale(cookie) ? cookie : negotiateLocale(acceptLanguage);
}

/** Value for `document.cookie`: a functional cookie, readable by the server on the next request. */
export function localeCookie(locale: Locale, secure: boolean): string {
  return `${LOCALE_COOKIE}=${locale}; path=/; max-age=${LOCALE_COOKIE_MAX_AGE}; SameSite=Lax${secure ? "; Secure" : ""}`;
}
