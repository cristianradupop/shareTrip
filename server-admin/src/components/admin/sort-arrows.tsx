"use client";

import { ArrowDownAZ, ArrowDownZA } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { SortDir } from "server-app/shared";
import { Button } from "@/components/ui/button";
import { sortHref } from "@/lib/sort";

const ARROWS = [
  { dir: "asc", label: "Sort A to Z", Icon: ArrowDownAZ },
  { dir: "desc", label: "Sort Z to A", Icon: ArrowDownZA },
] as const satisfies readonly { dir: SortDir; label: string; Icon: unknown }[];

/** A-Z / Z-A toggle for admin lists: the sort lives in the URL (`sort=asc|desc`), server-app does the ordering. */
export function SortArrows() {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const active = new URLSearchParams(search).get("sort");

  return (
    <div className="flex items-center gap-1">
      {ARROWS.map(({ dir, label, Icon }) => (
        <Button
          key={dir}
          type="button"
          size="icon-sm"
          variant={active === dir ? "secondary" : "ghost"}
          aria-label={label}
          aria-pressed={active === dir}
          title={label}
          onClick={() => router.push(sortHref(pathname, search, dir), { scroll: false })}
        >
          <Icon />
        </Button>
      ))}
    </div>
  );
}
