// Independent MRZ builders for tests (they do not use lib/mrz-build.ts, so a bug there cannot hide here).
const VALUES = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

export function cd(s: string): string {
  const w = [7, 3, 1];
  let sum = 0;
  for (let i = 0; i < s.length; i++) sum += (s[i] === "<" ? 0 : VALUES.indexOf(s[i])) * w[i % 3];
  return String(sum % 10);
}
const pad = (s: string, n: number) => s.padEnd(n, "<").slice(0, n);

type Opts = { country?: string; number?: string; dob?: string; expiry?: string; sex?: string; surname?: string; given?: string };
const D = { country: "ROU", number: "123456789", dob: "900101", expiry: "311231", sex: "F", surname: "POPESCU", given: "MARIA<ELENA" };
const names = (o: Required<Opts>) => `${o.surname}<<${o.given}`;

export function td3(over: Opts = {}): string {
  const o = { ...D, ...over };
  const l1 = pad(`P<${o.country}${names(o)}`, 44);
  const body = `${pad(o.number, 9)}${cd(pad(o.number, 9))}${o.country}${o.dob}${cd(o.dob)}${o.sex}${o.expiry}${cd(o.expiry)}${pad("", 14)}${cd(pad("", 14))}`;
  const l2 = body + cd(body.slice(0, 10) + body.slice(13, 20) + body.slice(21, 43));
  return `${l1}\n${l2}`;
}

export function td2(over: Opts = {}): string {
  const o = { ...D, ...over };
  const l1 = pad(`I<${o.country}${names(o)}`, 36);
  const n = pad(o.number, 9);
  const body = `${n}${cd(n)}${o.country}${o.dob}${cd(o.dob)}${o.sex}${o.expiry}${cd(o.expiry)}${pad("", 7)}`;
  const l2 = body + cd(body.slice(0, 10) + body.slice(13, 20) + body.slice(21, 35));
  return `${l1}\n${l2}`;
}

export function td1(over: Opts = {}): string {
  const o = { ...D, ...over };
  const n = pad(o.number, 9);
  const l1 = pad(`I<${o.country}${n}${cd(n)}`, 30);
  const mid = `${o.dob}${cd(o.dob)}${o.sex}${o.expiry}${cd(o.expiry)}${o.country}${pad("", 11)}`;
  const fin = cd(l1.slice(5, 30) + mid.slice(0, 7) + mid.slice(8, 15) + mid.slice(18, 29));
  return `${l1}\n${mid}${fin}\n${pad(names(o), 30)}`;
}
