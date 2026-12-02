// Pure parsers for the public feed query string. No DB and no `server-only`, so tests need no mocks.

import { isAccountGender, type AccountGender } from "@/lib/validators";

const CURSOR_TS = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_CITY_LENGTH = 100;

/** `ts` is the Postgres created_at at microsecond precision (no timezone), `id` the trip uuid. */
export function encodeFeedCursor(ts: string, id: string): string {
  return `${ts}|${id}`;
}

export function parseFeedCursor(raw: string | null | undefined): { ts: string; id: string } | null {
  if (!raw) return null;
  const parts = raw.split("|");
  if (parts.length !== 2) return null;
  const [ts, id] = parts;
  if (!CURSOR_TS.test(ts) || !UUID.test(id)) return null;
  return { ts, id };
}

/** The viewer a feed query needs for the join state, from the session user; gender is null when unset or unknown. */
export function feedViewer(u: { id: string; gender?: unknown }): { id: string; gender: AccountGender | null } {
  return { id: u.id, gender: isAccountGender(u.gender) ? u.gender : null };
}

export function parseFeedCity(raw: string | null | undefined): { ok: true; city: string | undefined } | { ok: false } {
  const city = (raw ?? "").trim();
  if (city.length > MAX_CITY_LENGTH) return { ok: false };
  return { ok: true, city: city || undefined };
}

export function parseFeedCountry(raw: string | null | undefined): { ok: true; country: string | undefined } | { ok: false } {
  const country = (raw ?? "").trim();
  if (country.length > MAX_CITY_LENGTH) return { ok: false };
  return { ok: true, country: country || undefined };
}

export type FeedMonth = { first: string; last: string };

/** "YYYY-MM" (year 2000-2100) to the first and last day of that month as ISO dates; no JS Date reaches the SQL. */
export function parseFeedMonth(raw: string | null | undefined): { ok: true; month: FeedMonth | undefined } | { ok: false } {
  if (!raw) return { ok: true, month: undefined };
  const m = /^(\d{4})-(\d{2})$/.exec(raw);
  if (!m) return { ok: false };
  const year = Number(m[1]);
  const month = Number(m[2]);
  if (year < 2000 || year > 2100 || month < 1 || month > 12) return { ok: false };
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return { ok: true, month: { first: `${m[1]}-${m[2]}-01`, last: `${m[1]}-${m[2]}-${String(lastDay).padStart(2, "0")}` } };
}
