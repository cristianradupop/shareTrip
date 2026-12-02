import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";
import { JOINER_TRIP_STATUSES, REQUEST_STATUSES, quickGuideState } from "@/lib/joiner";
import da from "./messages/da.json";
import de from "./messages/de.json";
import en from "./messages/en.json";
import fr from "./messages/fr.json";
import ro from "./messages/ro.json";
import ru from "./messages/ru.json";
import zh from "./messages/zh.json";

const tr = (locale: string, messages: object) =>
  createTranslator({ locale, messages: messages as never }) as unknown as (key: string, values?: Record<string, unknown>) => string;

describe("en messages", () => {
  const t = tr("en", en);
  it("card.spotsLeft pluralises", () => {
    expect(t("card.spotsLeft", { count: 1 })).toBe("1 spot left");
    expect(t("card.spotsLeft", { count: 6 })).toBe("6 spots left");
  });
  it("card.seatsTaken fills both numbers", () => {
    expect(t("card.seatsTaken", { taken: 3, total: 8 })).toBe("3 of 8 seats taken");
  });
  it("rating.reviews pluralises", () => {
    expect(t("rating.reviews", { count: 1 })).toBe("1 review");
    expect(t("rating.reviews", { count: 12 })).toBe("12 reviews");
  });
  it("rating.label renders the average and count", () => {
    expect(t("rating.label", { average: "4.8", count: 12 })).toBe("★ 4.8 (12)");
  });
});

const lookup = (messages: unknown, key: string): unknown =>
  key.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], messages);

describe("joiner keys in en", () => {
  const t = tr("en", en);
  it.each(REQUEST_STATUSES)("joiner.status.request.%s exists", (s) => {
    expect(typeof lookup(en, `joiner.status.request.${s}`)).toBe("string");
  });
  it.each(JOINER_TRIP_STATUSES)("joiner.status.trip.%s exists", (s) => {
    expect(typeof lookup(en, `joiner.status.trip.${s}`)).toBe("string");
  });
  const ids = quickGuideState({ profileComplete: false, hasRequested: false, dismissed: false }).steps.map((s) => s.id);
  it.each(ids)("quick guide step %s has title, hint and cta", (id) => {
    for (const part of ["title", "hint", "cta"]) {
      expect(typeof lookup(en, `joiner.guide.${id}.${part}`)).toBe("string");
    }
  });
  it("joiner.requests.pending pluralises", () => {
    expect(t("joiner.requests.pending", { count: 1 })).toBe("1 request is awaiting a reply.");
    expect(t("joiner.requests.pending", { count: 3 })).toBe("3 requests are awaiting a reply.");
  });
  it("rating.stars pluralises (1 / 2+)", () => {
    expect(t("rating.stars", { count: 1 })).toMatch(/\b1 star\b/);
    expect(t("rating.stars", { count: 2 })).toMatch(/\b2 stars\b/);
    expect(t("rating.stars", { count: 5 })).toMatch(/\b5 stars\b/);
  });
});

describe("ru joiner.requests.pending (one / few / many)", () => {
  const t = tr("ru", ru);
  const text = (n: number) => t("joiner.requests.pending", { count: n });
  it("puts the count in every form", () => {
    for (const n of [1, 3, 5, 21]) expect(text(n)).toContain(String(n));
  });
  it("1 and 21 share the 'one' form; 3 is 'few'; 5 is 'many'", () => {
    const word = (n: number) => text(n).replace(String(n), "").trim();
    expect(word(21)).toBe(word(1));
    expect(word(3)).not.toBe(word(1));
    expect(word(5)).not.toBe(word(1));
    expect(word(3)).not.toBe(word(5));
  });
});

describe("zh and da render joiner.requests.pending", () => {
  it.each([
    ["zh", zh],
    ["da", da],
  ])("%s", (locale, messages) => {
    const t = tr(locale, messages);
    for (const n of [1, 6]) expect(t("joiner.requests.pending", { count: n })).toContain(String(n));
  });
});

describe("password toggle labels", () => {
  it("auth.passwordToggle.show / hide exist in en with the English e2e wording", () => {
    const t = tr("en", en);
    expect(t("auth.passwordToggle.show")).toBe("Show password");
    expect(t("auth.passwordToggle.hide")).toBe("Hide password");
  });
});

describe("ru plurals (one / few / many)", () => {
  const t = tr("ru", ru);
  const word = (n: number) => t("card.spotsLeft", { count: n }).replace(String(n), "").trim();
  it("puts the count in every form", () => {
    for (const n of [1, 3, 5, 21]) expect(t("card.spotsLeft", { count: n })).toContain(String(n));
  });
  it("1 and 21 share the 'one' form; 3 is 'few'; 5 is 'many'", () => {
    expect(word(21)).toBe(word(1));
    expect(word(3)).not.toBe(word(1));
    expect(word(5)).not.toBe(word(1));
    expect(word(3)).not.toBe(word(5));
  });
});

describe("home.destinations", () => {
  it.each(Object.entries({ en, da, de, ru, zh, fr: fr, ro: ro }))("%s does not print the number itself (no '#')", (_l, messages) => {
    expect((messages as { home: { destinations: string } }).home.destinations).not.toContain("#");
  });
});

describe("other locales render without throwing", () => {
  it.each([
    ["zh", zh],
    ["da", da],
    ["de", de],
  ])("%s", (locale, messages) => {
    const t = tr(locale, messages);
    for (const n of [1, 6]) {
      expect(t("card.spotsLeft", { count: n })).toContain(String(n));
      expect(t("rating.reviews", { count: n })).toContain(String(n));
    }
    expect(t("card.seatsTaken", { taken: 3, total: 8 })).toMatch(/3.*8/);
  });
});
