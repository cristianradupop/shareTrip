import { LIST_MAX_PAGE, type JoinerTripsWhen } from "server-app/shared";

/** Reads the `page` search param: missing gives 1, anything that is not a page number gives null. */
export function parsePageParam(v: string | string[] | undefined): number | null {
  if (v === undefined) return 1;
  if (typeof v !== "string" || !/^\d+$/.test(v)) return null;
  const n = Number(v);
  return n >= 1 && n <= LIST_MAX_PAGE ? n : null;
}

/** Link to a list page; the default page and the default `when` stay out of the URL. */
export function pageHref(base: string, opts: { page: number; when?: JoinerTripsWhen }): string {
  const q = new URLSearchParams();
  if (opts.when && opts.when !== "upcoming") q.set("when", opts.when);
  if (opts.page > 1) q.set("page", String(opts.page));
  const s = q.toString();
  return s ? `${base}?${s}` : base;
}

/** Page numbers to show: first, last and the current page with its neighbours; "gap" stands for skipped pages. */
export function pageWindow(page: number, pageCount: number): (number | "gap")[] {
  const keep = new Set([1, pageCount, page - 1, page, page + 1]);
  const nums = [...keep].filter((n) => n >= 1 && n <= pageCount).sort((a, b) => a - b);
  const out: (number | "gap")[] = [];
  for (const n of nums) {
    const prev = out[out.length - 1];
    if (typeof prev === "number" && n - prev === 2) out.push(prev + 1);
    else if (typeof prev === "number" && n - prev > 2) out.push("gap");
    out.push(n);
  }
  return out;
}
