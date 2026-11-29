// Page-number paging contract shared by the list endpoints and the server-admin pagers.

export const LIST_PAGE_SIZE = 12;
export const LIST_MAX_LIMIT = 100;
export const LIST_MAX_PAGE = 10_000;

export type PageInfo = { total: number; page: number; limit: number; pageCount: number };

export type JoinerTripsWhen = "upcoming" | "past";

function positiveInt(v: string | null): number | null {
  if (v === null || !/^\d+$/.test(v)) return null;
  const n = Number(v);
  return n >= 1 ? n : null;
}

export function parsePaging(sp: URLSearchParams): { page: number; limit: number } {
  const page = Math.min(positiveInt(sp.get("page")) ?? 1, LIST_MAX_PAGE);
  const limit = Math.min(positiveInt(sp.get("limit")) ?? LIST_PAGE_SIZE, LIST_MAX_LIMIT);
  return { page, limit };
}

export function parseWhen(v: string | null | undefined): JoinerTripsWhen {
  return v === "past" ? "past" : "upcoming";
}

export function pageInfo(total: number, page: number, limit: number): PageInfo {
  return { total, page, limit, pageCount: Math.max(1, Math.ceil(total / limit)) };
}
