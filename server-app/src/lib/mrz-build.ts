import { checkDigit, type MrzFormat } from "./mrz";

export type BuildMrzInput = {
  format: MrzFormat;
  issuingCountry: string;
  documentNumber: string;
  surname: string;
  givenNames: string;
  birthDate: string;
  sex: "F" | "M" | "X";
  expiresOn: string;
};

const pad = (s: string, n: number) => s.padEnd(n, "<").slice(0, n);
const cd = (s: string) => String(checkDigit(s));
const filler = (s: string) => s.toUpperCase().trim().replace(/\s+/g, "<");
// "2031-12-31" -> "311231"
const yymmdd = (iso: string) => iso.slice(2, 4) + iso.slice(5, 7) + iso.slice(8, 10);

// Builds valid MRZ lines (ICAO 9303) for the demo specimens and the seed.
export function buildMrz(i: BuildMrzInput): string {
  const names = `${filler(i.surname)}<<${filler(i.givenNames)}`;
  const number = pad(i.documentNumber.toUpperCase(), 9);
  const dob = yymmdd(i.birthDate);
  const expiry = yymmdd(i.expiresOn);

  if (i.format === "TD1") {
    const l1 = pad(`I<${i.issuingCountry}${number}${cd(number)}`, 30);
    const mid = `${dob}${cd(dob)}${i.sex}${expiry}${cd(expiry)}${i.issuingCountry}${pad("", 11)}`;
    const final = cd(l1.slice(5, 30) + mid.slice(0, 7) + mid.slice(8, 15) + mid.slice(18, 29));
    return [l1, mid + final, pad(names, 30)].join("\n");
  }

  const body = `${number}${cd(number)}${i.issuingCountry}${dob}${cd(dob)}${i.sex}${expiry}${cd(expiry)}`;
  if (i.format === "TD2") {
    const l1 = pad(`I<${i.issuingCountry}${names}`, 36);
    const l2 = body + pad("", 7);
    return [l1, l2 + cd(l2.slice(0, 10) + l2.slice(13, 20) + l2.slice(21, 35))].join("\n");
  }
  const l1 = pad(`P<${i.issuingCountry}${names}`, 44);
  const l2 = body + pad("", 14) + cd(pad("", 14));
  return [l1, l2 + cd(l2.slice(0, 10) + l2.slice(13, 20) + l2.slice(21, 43))].join("\n");
}
