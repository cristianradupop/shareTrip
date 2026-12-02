import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const LOCALES = ["en", "ro", "fr", "de", "zh", "da", "ru"] as const;

function load(locale: string): Record<string, unknown> {
  const url = new URL(`./messages/${locale}.json`, import.meta.url);
  return JSON.parse(readFileSync(fileURLToPath(url), "utf8"));
}

function flatten(obj: Record<string, unknown>, prefix = ""): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object") Object.assign(out, flatten(v as Record<string, unknown>, key));
    else out[key] = String(v);
  }
  return out;
}

// Top-level ICU arguments: {name} or {name, plural|select, ...}. Branch bodies are ignored on purpose
// (a locale may drop "one" or add "few"), but "#" and nested arguments are not part of the set.
function placeholders(msg: string): string[] {
  const names = new Set<string>();
  let depth = 0;
  for (let i = 0; i < msg.length; i++) {
    if (msg[i] === "{") {
      if (depth === 0) {
        const m = /^\{\s*([A-Za-z0-9_]+)/.exec(msg.slice(i));
        if (m) names.add(m[1]);
      }
      depth++;
    } else if (msg[i] === "}") depth--;
  }
  return [...names].sort();
}

const en = flatten(load("en"));

describe("message files", () => {
  it("en.json has a meta namespace", () => {
    expect(Object.keys(en).some((k) => k.startsWith("meta."))).toBe(true);
  });

  for (const locale of LOCALES) {
    it(`${locale}.json has exactly the keys of en.json`, () => {
      expect(Object.keys(flatten(load(locale))).sort()).toEqual(Object.keys(en).sort());
    });

    it(`${locale}.json uses the same {placeholders} as en.json for every key`, () => {
      const flat = flatten(load(locale));
      for (const [key, msg] of Object.entries(en)) {
        expect(placeholders(flat[key] ?? ""), key).toEqual(placeholders(msg));
      }
    });
  }
});
