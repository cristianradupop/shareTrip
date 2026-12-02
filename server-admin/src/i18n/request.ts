import { cookies, headers } from "next/headers";
import { getRequestConfig } from "next-intl/server";
import { DEFAULT_LOCALE, LOCALE_COOKIE, resolveLocale, type Locale } from "./config";
import { mergeMessages } from "./merge-messages";
import en from "./messages/en.json";

type Messages = typeof en;

async function loadMessages(locale: Locale): Promise<Messages> {
  if (locale === DEFAULT_LOCALE) return en;
  const localized = (await import(`./messages/${locale}.json`)).default as Record<string, unknown>;
  return mergeMessages(en, localized) as Messages;
}

// No i18n routing: the language comes from the NEXT_LOCALE cookie, else Accept-Language. Never writes a cookie.
export default getRequestConfig(async () => {
  const [cookieStore, headerStore] = await Promise.all([cookies(), headers()]);
  const locale = resolveLocale(cookieStore.get(LOCALE_COOKIE)?.value, headerStore.get("accept-language"));
  return { locale, messages: await loadMessages(locale), timeZone: "UTC" };
});
