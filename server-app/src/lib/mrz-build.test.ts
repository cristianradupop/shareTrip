import { describe, expect, it } from "vitest";
import { parseMrz } from "./mrz";
import { buildMrz } from "./mrz-build";

// Assumed API (plan T1): buildMrz({ format: "TD3"|"TD2"|"TD1", issuingCountry, documentNumber, surname,
//   givenNames, birthDate (YYYY-MM-DD), sex: "F"|"M"|"X", expiresOn (YYYY-MM-DD) }) -> string (lines joined by "\n").
const base = {
  issuingCountry: "ROU",
  documentNumber: "AB1234567",
  surname: "POPESCU",
  givenNames: "MARIA ELENA",
  birthDate: "1990-01-01",
  sex: "F" as const,
  expiresOn: "2031-12-31",
};

describe("buildMrz", () => {
  it.each([
    ["TD3", 2, 44, "passport"],
    ["TD2", 2, 36, "id_card"],
    ["TD1", 3, 30, "id_card"],
  ] as const)("%s has %i lines of %i chars and round-trips through parseMrz", (format, lines, width, docType) => {
    const text = buildMrz({ ...base, format });
    const rows = text.split("\n");
    expect(rows).toHaveLength(lines);
    for (const r of rows) expect(r).toHaveLength(width);
    expect(parseMrz(text)).toMatchObject({
      format,
      docType,
      issuingCountry: "ROU",
      documentNumber: "AB1234567",
      surname: "POPESCU",
      givenNames: "MARIA ELENA",
      expiresOn: "2031-12-31",
    });
  });
});
