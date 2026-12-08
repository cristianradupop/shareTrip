import type { FeedPlace } from "server-app/shared";

export type { FeedPlace };

export type FeedFilters = { country?: string; city?: string; month?: string };

const MONTH_RE = /^(\d{4})-(0[1-9]|1[0-2])$/;
const MAX_TEXT = 100;

export const isValidMonth = (value: string) => MONTH_RE.test(value);

export const monthKey = (year: number, monthIndex: number) => `${year}-${String(monthIndex + 1).padStart(2, "0")}`;

export function parseMonth(value: string | undefined): { year: number; monthIndex: number } | null {
  const m = value ? MONTH_RE.exec(value) : null;
  return m ? { year: Number(m[1]), monthIndex: Number(m[2]) - 1 } : null;
}

const text = (value: string | string[] | undefined) => {
  const v = (Array.isArray(value) ? value[0] : value)?.trim();
  return v && v.length <= MAX_TEXT ? v : undefined;
};

/** Reads the filters from URL query values; anything malformed is dropped. */
export function parseFilters(query: Record<string, string | string[] | undefined>): FeedFilters {
  const month = text(query.month);
  return {
    country: text(query.country),
    city: text(query.city),
    month: month && isValidMonth(month) ? month : undefined,
  };
}

export const hasFilters = (f: FeedFilters) => Boolean(f.country || f.city || f.month);

/** The query string (no leading `?`) for the page URL; empty when no filter is set. */
export function filtersToSearch(f: FeedFilters): string {
  const q = new URLSearchParams();
  if (f.country) q.set("country", f.country);
  if (f.city) q.set("city", f.city);
  if (f.month) q.set("month", f.month);
  return q.toString();
}

/** The list's spelling of a value the server matches case-insensitively (a shared `?country=italy` link). */
export function canonical(list: string[], value: string | undefined): string | undefined {
  if (!value) return value;
  return list.find((v) => v.toLowerCase() === value.toLowerCase()) ?? value;
}

export function countriesOf(places: FeedPlace[]): string[] {
  return [...new Set(places.map((p) => p.country))].sort((a, b) => a.localeCompare(b));
}

/** Cities of the chosen country, or every city when none is chosen. */
export function citiesFor(places: FeedPlace[], country: string | undefined): string[] {
  const wanted = country?.toLowerCase();
  const list = places.filter((p) => !wanted || p.country.toLowerCase() === wanted).map((p) => p.city);
  return [...new Set(list)].sort((a, b) => a.localeCompare(b));
}

/** Picking a country drops a city that is not in it. */
export function withCountry(f: FeedFilters, country: string | undefined, places: FeedPlace[]): FeedFilters {
  const inCountry = (c: string) => citiesFor(places, country).some((x) => x.toLowerCase() === c.toLowerCase());
  const city = f.city && country && !inCountry(f.city) ? undefined : f.city;
  return { ...f, country, city };
}

/** Month buttons need a year inside the allowed window: the current year to two years ahead. */
export const monthYears = (currentYear: number) => ({ min: currentYear, max: currentYear + 2 });

/** A month that has fully ended: the feed only lists upcoming trips, so picking it can only show "0 trips". */
export const isPastMonth = (year: number, monthIndex: number, now: Date = new Date()): boolean =>
  year < now.getFullYear() || (year === now.getFullYear() && monthIndex < now.getMonth());

export function monthName(locale: string, monthIndex: number): string {
  return new Intl.DateTimeFormat(locale, { month: "short", timeZone: "UTC" }).format(Date.UTC(2000, monthIndex, 1));
}

export function monthLabel(locale: string, month: string): string {
  const parsed = parseMonth(month);
  if (!parsed) return month;
  return `${monthName(locale, parsed.monthIndex)} ${parsed.year}`;
}
