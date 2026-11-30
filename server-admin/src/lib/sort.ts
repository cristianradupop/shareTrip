import type { SortDir } from "server-app/shared";

/** Builds the list URL for a clicked sort arrow: the active arrow clears the sort, any other sets it. `page` is always dropped. */
export function sortHref(pathname: string, search: string, clicked: SortDir): string {
  const params = new URLSearchParams(search);
  if (params.get("sort") === clicked) params.delete("sort");
  else params.set("sort", clicked);
  params.delete("page");
  const qs = params.toString();
  return qs ? `${pathname}?${qs}` : pathname;
}
