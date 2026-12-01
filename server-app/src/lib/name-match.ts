const words = (s: string): string[] =>
  s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toUpperCase()
    .split(/[^A-Z0-9]+/)
    .filter(Boolean);

function distanceAtMostOne(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1);
  const [long, short] = a.length > b.length ? [a, b] : [b, a];
  return long.slice(i + 1) === short.slice(i);
}

function wordMatches(word: string, candidates: string[]): boolean {
  return candidates.some((c) => (Math.min(word.length, c.length) <= 2 ? word === c : distanceAtMostOne(word, c)));
}

// True when every last-name word and at least one first-name word of the account appear in the MRZ name words
// (any order, diacritics and case ignored, one typo allowed in words longer than 2 chars).
export function nameMatches(account: { firstName: string; lastName: string }, mrzWords: string[]): boolean {
  const mrz = mrzWords.flatMap(words);
  const first = words(account.firstName);
  const last = words(account.lastName);
  if (first.length === 0 || last.length === 0 || mrz.length === 0) return false;
  return last.every((w) => wordMatches(w, mrz)) && first.some((w) => wordMatches(w, mrz));
}
