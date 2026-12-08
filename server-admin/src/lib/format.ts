import { ACCOUNT_GENDER_OPTIONS } from "server-app/shared";

// Dates come from Postgres as "YYYY-MM-DD" strings. Format them in UTC so they never shift a day.
const parse = (iso: string) => new Date(`${iso}T00:00:00Z`);

const FULL_DATE = { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" } as const;

// ICU puts no-break and thin spaces around the range dash; show plain spaces.
const plainSpaces = (s: string) => s.replace(/[   ]/g, " ");

/** `locale` is a BCP-47 tag (e.g. "de-DE"); the default keeps the English output of the zones that are not translated. */
export function formatDateRange(departure: string, back?: string | null, locale = "en-US") {
  const format = new Intl.DateTimeFormat(locale, FULL_DATE);
  const a = parse(departure);
  if (!back || back === departure) return plainSpaces(format.format(a));
  return plainSpaces(format.formatRange(a, parse(back)));
}

export function formatDay(iso: string, locale = "en-US") {
  return parse(iso.slice(0, 10)).toLocaleDateString(locale, FULL_DATE);
}

/** Month and year of an ISO timestamp, in UTC so it never shifts a month. */
export function formatMonthYear(iso: string, locale = "en-US") {
  return new Date(iso).toLocaleDateString(locale, { timeZone: "UTC", month: "long", year: "numeric" });
}

export function formatMoney(amount: string | number, currency: string, locale = "en-US") {
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(Number(amount));
}

export function accountGenderLabel(gender: string | null | undefined): string | null {
  return ACCOUNT_GENDER_OPTIONS.find((o) => o.value === gender)?.label ?? null;
}

export function initials(first: string, last: string) {
  return `${first[0] ?? ""}${last[0] ?? ""}`.toUpperCase();
}
