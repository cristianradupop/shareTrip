import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";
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
