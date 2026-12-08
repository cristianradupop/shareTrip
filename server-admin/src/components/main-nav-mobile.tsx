"use client";

import { Menu } from "lucide-react";
import Link from "next/link";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

/** Below `md` the landing links (Home, About, Contact) hide from the header row, so they move into this menu. */
export function MainNavMobile({ label, links }: { label: string; links: { href: string; key: string; text: string }[] }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        data-track="nav-mobile-menu"
        aria-label={label}
        className="inline-flex size-9 shrink-0 items-center justify-center rounded-full text-white outline-none transition-colors hover:bg-white/15 focus-visible:ring-2 focus-visible:ring-ring md:hidden"
      >
        <Menu className="size-5" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto min-w-40">
        {links.map((l) => (
          <DropdownMenuItem key={l.href} data-track={`nav-mobile-${l.key}`} render={<Link href={l.href} />}>
            {l.text}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
