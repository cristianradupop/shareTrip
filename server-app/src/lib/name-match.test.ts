import { describe, expect, it } from "vitest";
import { nameMatches } from "./name-match";

// mrzWords: the surname and given-name words of the MRZ, e.g. POP<<CRISTIAN<RADU -> ["POP", "CRISTIAN", "RADU"].
const mrz = ["POP", "CRISTIAN", "RADU"];
const acct = (firstName: string, lastName: string) => ({ firstName, lastName });

describe("nameMatches", () => {
  it("accepts 'Pop Cristian' against POP<<CRISTIAN<RADU (one of the first names is enough)", () => {
    expect(nameMatches(acct("Cristian", "Pop"), mrz)).toBe(true);
  });
  it("rejects a different person", () => {
    expect(nameMatches(acct("Ion", "Ionescu"), mrz)).toBe(false);
  });
  it("rejects when only the first name matches", () => {
    expect(nameMatches(acct("Cristian", "Ionescu"), mrz)).toBe(false);
  });
  it("rejects when only the last name matches", () => {
    expect(nameMatches(acct("Ion", "Pop"), mrz)).toBe(false);
  });
  it("allows one typo per word", () => {
    expect(nameMatches(acct("Cristan", "Pop"), mrz)).toBe(true);
    expect(nameMatches(acct("Cristian", "Popp"), mrz)).toBe(true);
  });
  it("rejects two typos in a word", () => {
    expect(nameMatches(acct("Crstan", "Pop"), mrz)).toBe(false);
  });
  it("ignores diacritics and case", () => {
    expect(nameMatches(acct("ȘTEFAN", "Țurcanu"), ["TURCANU", "STEFAN"])).toBe(true);
    expect(nameMatches(acct("cristian", "pop"), mrz)).toBe(true);
  });
  it("ignores word order (first and last name swapped)", () => {
    expect(nameMatches(acct("Pop", "Cristian"), mrz)).toBe(true);
  });
  it("needs every word of a compound last name", () => {
    expect(nameMatches(acct("Ana", "Pop Ionescu"), ["POP", "IONESCU", "ANA"])).toBe(true);
    expect(nameMatches(acct("Ana", "Pop Ionescu"), ["POP", "ANA"])).toBe(false);
  });
  it("requires an exact match for words of 2 chars or fewer", () => {
    expect(nameMatches(acct("Ion", "Li"), ["LI", "ION"])).toBe(true);
    expect(nameMatches(acct("Ion", "Lu"), ["LI", "ION"])).toBe(false);
  });
});
