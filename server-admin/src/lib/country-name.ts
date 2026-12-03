/**
 * Countries are free text typed by organizers (mostly English: "Italy", "Czech Republic").
 * For display only, a recognised name is shown in the reader's language through Intl.DisplayNames;
 * anything unrecognised is shown as typed. Filter values and URLs keep the stored spelling.
 */

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

// Common spellings Intl does not produce for its English region names.
const ALIASES: Record<string, string> = {
  usa: "US",
  "u.s.a.": "US",
  "united states of america": "US",
  america: "US",
  uk: "GB",
  "u.k.": "GB",
  "great britain": "GB",
  britain: "GB",
  england: "GB",
  scotland: "GB",
  wales: "GB",
  "czech republic": "CZ",
  czech: "CZ",
  holland: "NL",
  "the netherlands": "NL",
  turkey: "TR",
  "ivory coast": "CI",
  "south korea": "KR",
  korea: "KR",
  "north korea": "KP",
  russia: "RU",
  "republic of moldova": "MD",
  macedonia: "MK",
  uae: "AE",
  "vatican city": "VA",
  vatican: "VA",
  "bosnia and herzegovina": "BA",
  swaziland: "SZ",
  burma: "MM",
};

let byName: Map<string, string> | null = null;

const key = (name: string) =>
  name
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/&/g, "and")
    .replace(/\s+/g, " ");

/** English (and Romanian) region names -> ISO 3166 code, built once from Intl. */
function names(): Map<string, string> {
  if (byName) return byName;
  const map = new Map<string, string>();
  const readers = ["en", "ro"].map((l) => new Intl.DisplayNames([l], { type: "region", fallback: "none" }));
  for (const a of LETTERS) {
    for (const b of LETTERS) {
      const code = a + b;
      for (const reader of readers) {
        let name: string | undefined;
        try {
          name = reader.of(code);
        } catch {
          name = undefined;
        }
        if (name && name !== code && !map.has(key(name))) map.set(key(name), code);
      }
    }
  }
  for (const [alias, code] of Object.entries(ALIASES)) map.set(key(alias), code);
  byName = map;
  return map;
}

/** ISO code of a typed country name, or undefined when it is not recognised. */
export function countryCode(name: string): string | undefined {
  return names().get(key(name));
}

const displayers = new Map<string, Intl.DisplayNames>();

/** The country as the reader's language spells it; the stored text when unrecognised. */
export function countryName(name: string, intlLocale: string): string {
  const code = countryCode(name);
  if (!code) return name;
  let d = displayers.get(intlLocale);
  if (!d) {
    d = new Intl.DisplayNames([intlLocale], { type: "region", fallback: "none" });
    displayers.set(intlLocale, d);
  }
  return d.of(code) ?? name;
}
