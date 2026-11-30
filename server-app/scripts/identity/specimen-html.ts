// HTML of an invented, generic demo identity document (card or passport page). The design is made up:
// it is not a copy of any real document. The MRZ is real (ICAO 9303 check digits) so the OCR can read it.
import { buildMrz } from "../../src/lib/mrz-build";

export type SpecimenInput = {
  kind: "passport" | "id_card";
  surname: string;
  givenNames: string;
  documentNumber: string;
  birthDate: string; // YYYY-MM-DD
  sex: "F" | "M" | "X";
  expiresOn: string; // YYYY-MM-DD
};

export const SPECIMEN_SIZE = { width: 2000, height: 1200 } as const;

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);

// The MRZ alphabet has no diacritics.
export const mrzText = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/-/g, " ")
    .replace(/[^A-Za-z ]/g, "")
    .trim()
    .toUpperCase();

export function specimenMrz(i: SpecimenInput): string {
  return buildMrz({
    format: i.kind === "passport" ? "TD3" : "TD1",
    issuingCountry: "ROU",
    documentNumber: i.documentNumber,
    surname: mrzText(i.surname),
    givenNames: mrzText(i.givenNames),
    birthDate: i.birthDate,
    sex: i.sex,
    expiresOn: i.expiresOn,
  });
}

export function renderSpecimenHtml(i: SpecimenInput): string {
  const title = i.kind === "passport" ? "DEMO PASSPORT" : "DEMO IDENTITY CARD";
  const mrzFontPx = i.kind === "passport" ? 40 : 52;
  const lines = specimenMrz(i).split("\n").map(escapeHtml).join("<br>");
  const field = (label: string, value: string) =>
    `<div class="f"><span>${label}</span><b>${escapeHtml(value)}</b></div>`;
  return `<!doctype html>
<html><head><meta charset="utf-8"><style>
  * { box-sizing: border-box; margin: 0; }
  body { width: ${SPECIMEN_SIZE.width}px; height: ${SPECIMEN_SIZE.height}px; background: #ffffff; font-family: Helvetica, Arial, sans-serif; color: #111; position: relative; overflow: hidden; }
  .frame { position: absolute; inset: 0; border: 14px solid #1f4e79; }
  .head { position: absolute; left: 60px; top: 44px; font-size: 40px; font-weight: 700; letter-spacing: 6px; color: #1f4e79; }
  .tag { position: absolute; right: 44px; top: 36px; font-size: 22px; font-weight: 700; letter-spacing: 3px; color: #b00020; border: 3px solid #b00020; padding: 4px 14px; }
  .photo { position: absolute; left: 60px; top: 130px; width: 240px; height: 300px; background: #d6e0ea; border: 2px solid #1f4e79; }
  .fields { position: absolute; left: 340px; top: 130px; right: 60px; display: grid; grid-template-columns: 1fr 1fr; gap: 22px 40px; }
  .f span { display: block; font-size: 18px; color: #555; text-transform: uppercase; letter-spacing: 1px; }
  .f b { display: block; font-size: 34px; margin-top: 2px; }
  .mrz { position: absolute; left: 0; right: 0; bottom: 0; height: 40%; background: #ffffff; border-top: 3px dashed #1f4e79; padding: 0 40px; display: flex; align-items: center; }
  .mrz div { font-family: "Courier New", Courier, monospace; font-weight: 700; font-size: ${mrzFontPx}px; line-height: 1.35; letter-spacing: 0; color: #000; white-space: nowrap; }
</style></head><body>
  <div class="frame"></div>
  <div class="head">${title}</div>
  <div class="tag">SPECIMEN</div>
  <div class="photo"></div>
  <div class="fields">
    ${field("Surname", i.surname.toUpperCase())}
    ${field("Given names", i.givenNames.toUpperCase())}
    ${field("Document no.", i.documentNumber)}
    ${field("Sex", i.sex)}
    ${field("Date of birth", i.birthDate)}
    ${field("Date of expiry", i.expiresOn)}
  </div>
  <div class="mrz"><div>${lines}</div></div>
</body></html>`;
}
