import type { Paging } from "server-app/shared";

/** Builds a list URL that keeps every other query param and always sets both `page` and `size`. */
export function pagingHref(pathname: string, search: string, next: Paging): string {
  const params = new URLSearchParams(search);
  params.set("page", String(next.page));
  params.set("size", String(next.size));
  return `${pathname}?${params.toString()}`;
}
