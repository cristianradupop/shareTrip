// Sort direction for the admin lists, shared by server-app (parses) and server-admin (URL state). No imports.

export const SORT_DIRS = ["asc", "desc"] as const;
export type SortDir = (typeof SORT_DIRS)[number];

/** Reads a `sort` query value; anything but exactly `asc` or `desc` means "no sort". */
export function parseSort(v: string | null | undefined): SortDir | undefined {
  return SORT_DIRS.find((d) => d === v);
}
