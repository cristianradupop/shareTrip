// Paging helpers shared by server-app (parses and clamps) and server-admin (URL state). No imports.

export const PAGE_SIZES = [10, 15, 20, 50] as const;
export const DEFAULT_PAGE_SIZE = 10;
export const MAX_PAGE = 10_000;

export type Paging = { page: number; size: number };
export type PageMeta = { page: number; size: number; total: number; pages: number };

/** Reads `page` and `size` query values; anything invalid falls back to page 1, size 10. */
export function parsePaging(page: string | null | undefined, size: string | null | undefined): Paging {
  const parsedSize = PAGE_SIZES.find((s) => String(s) === size) ?? DEFAULT_PAGE_SIZE;
  let parsedPage = 1;
  if (page && /^[1-9]\d*$/.test(page)) {
    parsedPage = page.length > 5 ? MAX_PAGE : Math.min(Number(page), MAX_PAGE);
  }
  return { page: parsedPage, size: parsedSize };
}

/** Page metadata for a counted list; a page past the end is clamped to the last page. */
export function pageMeta(page: number, size: number, total: number): PageMeta {
  const pages = Math.max(1, Math.ceil(total / size));
  return { page: Math.min(Math.max(1, page), pages), size, total, pages };
}
