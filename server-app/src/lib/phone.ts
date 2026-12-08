import { cleanPhone, PHONE_PATTERN } from "./validators";

/** Best-effort fix of a stored phone number to the `+<digits>` rule; null when it cannot be fixed. */
export function normalizePhone(raw: string): string | null {
  const value = cleanPhone(raw);
  return PHONE_PATTERN.test(value) ? value : null;
}

/** Already valid rows appear in neither list. */
export function planPhoneFixes(rows: { id: string; phone: string }[]): {
  changes: { id: string; from: string; to: string }[];
  unfixable: string[];
} {
  const changes: { id: string; from: string; to: string }[] = [];
  const unfixable: string[] = [];
  for (const row of rows) {
    if (PHONE_PATTERN.test(row.phone)) continue;
    const to = normalizePhone(row.phone);
    if (to === null) unfixable.push(row.id);
    else changes.push({ id: row.id, from: row.phone, to });
  }
  return { changes, unfixable };
}
