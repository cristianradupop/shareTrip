"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { PAGE_SIZES, type PageMeta } from "server-app/shared";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { pagingHref } from "@/lib/pagination";

const sizeItems = PAGE_SIZES.map((s) => ({ value: String(s), label: String(s) }));

type ListPaginationProps = {
  size: number;
  hasPrev: boolean;
  hasNext: boolean;
  onPrev: () => void;
  onNext: () => void;
  onSizeChange: (size: number) => void;
  summary?: { page: number; pages: number; total: number };
  busy?: boolean;
};

export function ListPagination({ size, hasPrev, hasNext, onPrev, onNext, onSizeChange, summary, busy }: ListPaginationProps) {
  const t = useTranslations("pagination");
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
      <div className="flex items-center gap-2">
        <span className="text-muted-foreground">{t("perPage")}</span>
        <Select
          items={sizeItems}
          value={String(size)}
          onValueChange={(value) => {
            if (value) onSizeChange(Number(value));
          }}
        >
          <SelectTrigger size="sm" aria-label={t("perPage")} disabled={busy}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {sizeItems.map((item) => (
              <SelectItem key={item.value} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {summary && <span className="text-muted-foreground">{t("summary", summary)}</span>}
        <Button variant="outline" size="icon" disabled={!hasPrev || busy} aria-label={t("previous")} data-track="pagination-prev" onClick={onPrev}>
          <ChevronLeft />
        </Button>
        <Button variant="outline" size="icon" disabled={!hasNext || busy} aria-label={t("next")} data-track="pagination-next" onClick={onNext}>
          <ChevronRight />
        </Button>
      </div>
    </div>
  );
}

/** Pagination bar for server-rendered lists: page and size live in the URL, other params are kept. */
export function UrlPagination({ meta, summary = false, listId }: { meta: PageMeta; summary?: boolean; listId: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams().toString();

  function go(page: number, size: number) {
    router.push(pagingHref(pathname, search, { page, size }), { scroll: false });
    document.getElementById(listId)?.scrollIntoView({ block: "start" });
  }

  return (
    <ListPagination
      size={meta.size}
      hasPrev={meta.page > 1}
      hasNext={meta.page < meta.pages}
      onPrev={() => go(meta.page - 1, meta.size)}
      onNext={() => go(meta.page + 1, meta.size)}
      onSizeChange={(size) => go(1, size)}
      summary={summary ? { page: meta.page, pages: meta.pages, total: meta.total } : undefined}
    />
  );
}
