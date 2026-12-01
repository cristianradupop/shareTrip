import type { IdDocType } from "@/shared/identity";

export type MrzFormat = "TD3" | "TD2" | "TD1";

export type MrzResult = {
  format: MrzFormat;
  docType: IdDocType;
  issuingCountry: string;
  documentNumber: string;
  surname: string;
  givenNames: string;
  expiresOn: string | null;
};

const WEIGHTS = [7, 3, 1];

function charValue(c: string): number {
  if (c === "<") return 0;
  if (c >= "0" && c <= "9") return c.charCodeAt(0) - 48;
  if (c >= "A" && c <= "Z") return c.charCodeAt(0) - 55;
  return -1;
}

// ICAO 9303 check digit (weights 7-3-1). Returns -1 when the field holds a character outside the MRZ alphabet.
export function checkDigit(field: string): number {
  let sum = 0;
  for (let i = 0; i < field.length; i++) {
    const v = charValue(field[i]);
    if (v < 0) return -1;
    sum += v * WEIGHTS[i % 3];
  }
  return sum % 10;
}

const TO_DIGIT: Record<string, string> = { O: "0", Q: "0", D: "0", I: "1", B: "8", S: "5", Z: "2" };
const TO_LETTER: Record<string, string> = { "0": "O", "1": "I", "8": "B", "5": "S", "2": "Z" };

const asDigits = (s: string) => s.replace(/[OQDIBSZ]/g, (c) => TO_DIGIT[c]);
const asLetters = (s: string) => s.replace(/[01852]/g, (c) => TO_LETTER[c]);

// A check digit field is valid when, after fixing OCR noise, it is a digit equal to checkDigit(data).
function digitOk(data: string, check: string): boolean {
  const d = asDigits(check);
  return /^\d$/.test(d) && checkDigit(data) === Number(d);
}

function toIsoDate(yymmdd: string): string | null {
  if (!/^\d{6}$/.test(yymmdd)) return null;
  const month = Number(yymmdd.slice(2, 4));
  const day = Number(yymmdd.slice(4, 6));
  const year = 2000 + Number(yymmdd.slice(0, 2));
  if (month < 1 || month > 12 || day < 1 || day > new Date(Date.UTC(year, month, 0)).getUTCDate()) return null;
  return `${year}-${yymmdd.slice(2, 4)}-${yymmdd.slice(4, 6)}`;
}

function parseNames(field: string): { surname: string; givenNames: string } | null {
  const [surnamePart, ...rest] = asLetters(field).split("<<");
  const words = (s: string) => s.split("<").filter(Boolean).join(" ");
  const surname = words(surnamePart);
  if (!surname) return null;
  return { surname, givenNames: words(rest.join("<")) };
}

function docTypeOf(format: MrzFormat, typeChar: string): IdDocType | null {
  const c = asLetters(typeChar);
  if (format === "TD3") return c === "P" ? "passport" : null;
  return c === "I" || c === "A" || c === "C" ? "id_card" : null;
}

function parseLines(format: MrzFormat, lines: string[]): MrzResult | null {
  const l1 = lines[0];
  const l2 = lines[1];
  const docType = docTypeOf(format, l1[0]);
  if (!docType) return null;
  const issuingCountry = asLetters(l1.slice(2, 5));
  if (!/^[A-Z]{3}$/.test(issuingCountry)) return null;

  let names: string;
  let number: string;
  let expiry: string;
  let dobOk: boolean;
  let expOk: boolean;
  let finalOk: boolean;

  if (format === "TD1") {
    const l3 = lines[2];
    const dob = asDigits(l2.slice(0, 7));
    expiry = asDigits(l2.slice(8, 15));
    number = l1.slice(5, 14);
    names = l3;
    dobOk = digitOk(dob.slice(0, 6), dob[6]);
    expOk = digitOk(expiry.slice(0, 6), expiry[6]);
    finalOk = digitOk(l1.slice(5, 30) + dob + expiry + l2.slice(18, 29), l2[29]);
    if (!digitOk(number, l1[14])) return null;
    expiry = expiry.slice(0, 6);
  } else {
    const dob = asDigits(l2.slice(13, 20));
    expiry = asDigits(l2.slice(21, 28));
    number = l2.slice(0, 9);
    names = l1.slice(5);
    dobOk = digitOk(dob.slice(0, 6), dob[6]);
    expOk = digitOk(expiry.slice(0, 6), expiry[6]);
    const tail = format === "TD3" ? l2.slice(28, 43) : l2.slice(28, 35);
    finalOk = digitOk(l2.slice(0, 10) + dob + expiry + tail, l2[format === "TD3" ? 43 : 35]);
    if (!digitOk(number, l2[9])) return null;
    // A filled personal-number field of a passport has its own check digit (an empty one may carry `<` or 0).
    if (format === "TD3" && !/^<*$/.test(l2.slice(28, 42)) && !digitOk(l2.slice(28, 42), l2[42])) return null;
    expiry = expiry.slice(0, 6);
  }

  if (!dobOk || !expOk || !finalOk) return null;
  const parsed = parseNames(names);
  const expiresOn = toIsoDate(expiry);
  if (!parsed || !expiresOn) return null;
  return {
    format,
    docType,
    issuingCountry,
    documentNumber: number.replace(/<+$/, ""),
    ...parsed,
    expiresOn,
  };
}

const WIDTH: Record<MrzFormat, { width: number; count: number }> = {
  TD3: { width: 44, count: 2 },
  TD2: { width: 36, count: 2 },
  TD1: { width: 30, count: 3 },
};

const MAX_FILLER_DRIFT = 10;

// OCR often shortens or lengthens a run of filler `<`. Resizes the longest run so the line reaches the
// expected width (the long run is the trailing filler or the empty optional-data field, never a check digit).
// Returns null when that is not possible; a wrong guess still fails later on the check digits.
function fitLine(line: string, width: number): string | null {
  if (line.length === width) return line;
  const delta = width - line.length;
  if (Math.abs(delta) > MAX_FILLER_DRIFT) return null;
  let best: RegExpExecArray | null = null;
  for (const m of line.matchAll(/<+/g)) if (!best || m[0].length > best[0].length) best = m;
  if (!best || best[0].length + delta < 1) return null;
  return line.slice(0, best.index) + "<".repeat(best[0].length + delta) + line.slice(best.index + best[0].length);
}

// Reads the MRZ out of OCR text. Returns null unless every check digit holds.
export function parseMrz(text: string): MrzResult | null {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, "").toUpperCase())
    .filter(Boolean);
  for (let i = 0; i < lines.length; i++) {
    for (const format of ["TD3", "TD2", "TD1"] as const) {
      const { width, count } = WIDTH[format];
      const chunk = lines.slice(i, i + count);
      if (chunk.length < count) continue;
      const fitted = chunk.map((l) => fitLine(l, width));
      if (fitted.some((l) => l === null)) continue;
      const result = parseLines(format, fitted as string[]);
      if (result) return result;
    }
  }
  return null;
}

