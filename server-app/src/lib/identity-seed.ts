import type { IdDocType } from "@/shared/identity";

export type SeedCandidate = { id: string; role: string | null; createdAt: Date };
export type SeedPick = { id: string; docType: IdDocType };

// Half of the non-admin accounts (the even positions, ordered by creation then id) get a seeded
// verification. Deterministic, so a repeated run picks the same people. The document type alternates.
export function pickSeedHalf(users: SeedCandidate[]): SeedPick[] {
  const ordered = users
    .filter((u) => u.role !== "admin")
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return ordered
    .filter((_, i) => i % 2 === 0)
    .map((u, n): SeedPick => ({ id: u.id, docType: n % 2 === 0 ? "passport" : "id_card" }));
}
