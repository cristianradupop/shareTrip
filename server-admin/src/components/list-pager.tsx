import Link from "next/link";
import type { JoinerTripsWhen } from "server-app/shared";
import { buttonVariants } from "@/components/ui/button";
import { pageHref, pageWindow } from "@/lib/paging";
import { cn } from "@/lib/utils";

type Props = {
  basePath: string;
  page: number;
  pageCount: number;
  when?: JoinerTripsWhen;
};

export function ListPager({ basePath, page, pageCount, when }: Props) {
  if (pageCount <= 1) return null;

  const href = (p: number) => pageHref(basePath, { page: p, when });
  const disabled = "pointer-events-none opacity-50";

  return (
    <nav aria-label="Pagination" className="flex flex-col items-center gap-2 pt-4">
      <ul className="flex flex-wrap items-center justify-center gap-1">
        <li>
          {page > 1 ? (
            <Link href={href(page - 1)} rel="prev" className={buttonVariants({ variant: "outline" })}>
              Previous
            </Link>
          ) : (
            <span aria-disabled="true" className={cn(buttonVariants({ variant: "outline" }), disabled)}>
              Previous
            </span>
          )}
        </li>
        {pageWindow(page, pageCount).map((item, i) =>
          item === "gap" ? (
            <li key={`gap-${i}`} aria-hidden="true" className="px-1 text-muted-foreground">
              …
            </li>
          ) : (
            <li key={item}>
              <Link
                href={href(item)}
                aria-current={item === page ? "page" : undefined}
                aria-label={`Page ${item}`}
                className={buttonVariants({ variant: item === page ? "default" : "ghost", size: "icon" })}
              >
                {item}
              </Link>
            </li>
          ),
        )}
        <li>
          {page < pageCount ? (
            <Link href={href(page + 1)} rel="next" className={buttonVariants({ variant: "outline" })}>
              Next
            </Link>
          ) : (
            <span aria-disabled="true" className={cn(buttonVariants({ variant: "outline" }), disabled)}>
              Next
            </span>
          )}
        </li>
      </ul>
      <p className="text-xs text-muted-foreground">
        Page {page} of {pageCount}
      </p>
    </nav>
  );
}
