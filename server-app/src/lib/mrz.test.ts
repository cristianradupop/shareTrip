import { describe, expect, it } from "vitest";
import { cd, td1, td2, td3 } from "../test/mrz-fixtures";
import { checkDigit, parseMrz } from "./mrz";

// Assumed API (plan T1): checkDigit(field: string): number (ICAO 7-3-1);
// parseMrz(text) -> null | { format: "TD3"|"TD2"|"TD1", docType: "passport"|"id_card", issuingCountry: string,
//   documentNumber: string, surname: string, givenNames: string, expiresOn: string | null (YYYY-MM-DD) }.
const flip = (s: string, i: number) => s.slice(0, i) + String((Number(s[i]) + 1) % 10) + s.slice(i + 1);

describe("checkDigit", () => {
  it("matches the ICAO 9303 specimen values", () => {
    expect(checkDigit("520727")).toBe(3);
    expect(checkDigit("L898902C3")).toBe(6);
    expect(checkDigit("<<<<<<<<<")).toBe(0);
  });
});

describe("parseMrz", () => {
  it("parses a valid TD3 passport, any country", () => {
    const r = parseMrz(td3({ country: "GBR", number: "L898902C3", surname: "ERIKSSON", given: "ANNA<MARIA" }));
    expect(r).toMatchObject({
      format: "TD3",
      docType: "passport",
      issuingCountry: "GBR",
      documentNumber: "L898902C3",
      surname: "ERIKSSON",
      expiresOn: "2031-12-31",
    });
    expect(r?.givenNames).toBe("ANNA MARIA");
  });

  it("parses a valid TD2 Romanian ID card (old two-line)", () => {
    expect(parseMrz(td2())).toMatchObject({ format: "TD2", docType: "id_card", issuingCountry: "ROU", surname: "POPESCU", expiresOn: "2031-12-31" });
  });

  it("parses a valid TD1 Romanian CEI (three lines)", () => {
    expect(parseMrz(td1())).toMatchObject({ format: "TD1", docType: "id_card", issuingCountry: "ROU", documentNumber: "123456789", surname: "POPESCU" });
  });

  it.each([
    ["document number", 9],
    ["birth date", 19],
    ["expiry date", 27],
    ["final", 43],
  ])("returns null when the %s check digit is wrong (TD3)", (_n, i) => {
    const [l1, l2] = td3().split("\n");
    expect(parseMrz(`${l1}\n${flip(l2, i)}`)).toBeNull();
  });

  it("returns null for text with no MRZ", () => {
    expect(parseMrz("")).toBeNull();
    expect(parseMrz("hello world\nnot a document")).toBeNull();
  });

  it("fixes OCR noise per field: O for 0 in a date, 0 for O in letters", () => {
    const [l1, l2] = td3().split("\n");
    // positions 13..18 are the birth date 900101 -> 9OO1O1; the country in line 1 is R0U instead of ROU
    const noisy2 = l2.slice(0, 13) + "9OO1O1" + l2.slice(19);
    expect(parseMrz(`${l1.replace("ROU", "R0U")}\n${noisy2}`)).toMatchObject({ issuingCountry: "ROU", expiresOn: "2031-12-31" });
  });

  it("is null when the expiry date is impossible (30 Feb) even with valid check digits", () => {
    expect(parseMrz(td3({ expiry: "300231" }))).toBeNull();
    expect(parseMrz(td3({ expiry: "301331" }))).toBeNull();
  });

  describe("TD3 personal number field", () => {
    const personal = "AB12345678CD<<"; // 14 chars, not filler
    const withPersonal = (check: string) => {
      const [l1, l2] = td3().split("\n");
      const body = l2.slice(0, 28) + personal + check;
      const finalCd = cd(body.slice(0, 10) + body.slice(13, 20) + body.slice(21, 43));
      return `${l1}\n${body}${finalCd}`;
    };
    it("parses with the right personal-number check digit", () => {
      expect(parseMrz(withPersonal(cd(personal)))).toMatchObject({ format: "TD3", expiresOn: "2031-12-31" });
    });
    it("is null with a wrong personal-number check digit (final digit recomputed)", () => {
      expect(parseMrz(withPersonal(String((Number(cd(personal)) + 1) % 10)))).toBeNull();
    });
  });

  describe("filler-run length errors from OCR", () => {
    const o = { number: "XZ123456", dob: "900514", given: "MARIA" };
    const expected = { format: "TD3", surname: "POPESCU", givenNames: "MARIA", documentNumber: "XZ123456", expiresOn: "2031-12-31" };
    const [l1, l2] = td3(o).split("\n");

    it("TD3 line 1 filler shortened to 35 chars", () => {
      expect(parseMrz(`${l1.slice(0, 35)}\n${l2}`)).toMatchObject(expected);
    });
    it("TD3 line 1 filler lengthened by 3", () => {
      expect(parseMrz(`${l1}<<<\n${l2}`)).toMatchObject(expected);
    });
    it("TD3 line 2 long run shortened by 2", () => {
      expect(parseMrz(`${l1}\n${l2.slice(0, 30)}${l2.slice(32)}`)).toMatchObject(expected);
    });

    const [a, b, c] = td1().split("\n");
    const td1Expected = { format: "TD1", surname: "POPESCU", documentNumber: "123456789", expiresOn: "2031-12-31" };
    it("TD1 line 3 shortened and lengthened", () => {
      expect(parseMrz(`${a}\n${b}\n${c.slice(0, 26)}`)).toMatchObject(td1Expected);
      expect(parseMrz(`${a}\n${b}\n${c}<<<`)).toMatchObject(td1Expected);
    });
    it("TD1 line 1 optional-data run shortened by 1", () => {
      expect(parseMrz(`${a.slice(0, 29)}\n${b}\n${c}`)).toMatchObject(td1Expected);
    });

    it("is null when a line is more than 10 chars off", () => {
      expect(parseMrz(`${l1.slice(0, 33)}\n${l2}`)).toBeNull();
    });
    it("is null when a shortened line also has a wrong check digit", () => {
      const bad = l2.slice(0, 27) + String((Number(l2[27]) + 1) % 10) + l2.slice(28);
      expect(parseMrz(`${l1.slice(0, 35)}\n${bad.slice(0, 30)}${bad.slice(32)}`)).toBeNull();
    });
    it("is null when a wrong-length line has no < to stretch", () => {
      expect(parseMrz(`${"PAROUPOPESCUMARIAXZ".repeat(2)}\n${l2}`)).toBeNull();
    });
  });

  it("tolerates blank lines and surrounding whitespace", () => {
    expect(parseMrz(`\n  ${td3().replace("\n", "  \n\n")}  \n`)).toMatchObject({ format: "TD3" });
  });
});
