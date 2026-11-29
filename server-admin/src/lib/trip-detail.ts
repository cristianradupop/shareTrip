const DAY_MS = 24 * 60 * 60 * 1000;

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

export function tripPageTitle(city: string, country: string): string {
  return `${city}, ${country} · TripTogether`;
}
