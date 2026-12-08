import { isHttpUrl, type TripAccommodation } from "server-app/shared";

const DAY_MS = 24 * 60 * 60 * 1000;

export type AccommodationView = { own: true } | (TripAccommodation & { own?: false; linkHost?: string });

/** What the trip page shows: null when nothing is set, `{ own: true }` for "own", else the fields plus the link hostname (only for an http(s) link). */
export function accommodationView(accommodation: TripAccommodation | undefined): AccommodationView | null {
  if (!accommodation) return null;
  if (accommodation.type === "own") return { own: true };
  const { type, stars, roomType, facilities, location, link } = accommodation;
  // A link that is not http(s) is never shown, so it alone does not make a section.
  const showLink = Boolean(link && isHttpUrl(link));
  if (!type && stars === null && !roomType && facilities.length === 0 && !location && !showLink) return null;
  const view: AccommodationView = { ...accommodation };
  if (link && isHttpUrl(link)) view.linkHost = new URL(link).hostname;
  return view;
}

/** Inclusive length of a trip in days (UTC, `YYYY-MM-DD` inputs); null without a return date. */
export function tripLengthDays(departure: string, back: string | null): number | null {
  if (!back) return null;
  const start = Date.parse(`${departure}T00:00:00Z`);
  const end = Date.parse(`${back}T00:00:00Z`);
  if (Number.isNaN(start) || Number.isNaN(end)) return null;
  return Math.round((end - start) / DAY_MS) + 1;
}

/** One-line plain text for a meta description: whitespace collapsed, cut with "…" past `max`. */
export function metaDescription(theme: string, max = 160): string {
  const text = theme.replace(/\s+/g, " ").trim();
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
}
