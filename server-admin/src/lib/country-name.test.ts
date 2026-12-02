import { describe, expect, it } from "vitest";
import { countryCode, countryName } from "./country-name";

describe("countryName", () => {
  it("shows English names in the reader's language", () => {
    expect(countryName("Italy", "ro-RO")).toBe("Italia");
    expect(countryName("Germany", "ro-RO")).toBe("Germania");
    expect(countryName("Spain", "fr-FR")).toBe("Espagne");
  });

  it("ignores case, spaces and accents", () => {
    expect(countryCode("  italy ")).toBe("IT");
    expect(countryCode("România")).toBe("RO");
  });

  it("knows common aliases", () => {
    expect(countryCode("Czech Republic")).toBe("CZ");
    expect(countryCode("USA")).toBe("US");
    expect(countryCode("UK")).toBe("GB");
  });

  it("keeps unrecognised text as typed", () => {
    expect(countryName("Atlantis", "ro-RO")).toBe("Atlantis");
  });

  it("keeps English names in English", () => {
    expect(countryName("France", "en-US")).toBe("France");
  });
});
