"use client";

import { ChevronDown, LogOut } from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { UserAvatar, useLogout } from "@/components/user-menu";

const items = [
  { href: "/joiner", key: "dashboard", track: "nav-menu-dashboard" },
  { href: "/joiner/trips", key: "myTrips", track: "nav-menu-trips" },
  { href: "/joiner/requests", key: "myRequests", track: "nav-menu-requests" },
  { href: "/joiner/messages", key: "messages", track: "nav-menu-messages" },
  { href: "/joiner/profile", key: "myProfile", track: "nav-menu-profile" },
  { href: "/joiner/settings", key: "settings", track: "nav-menu-settings" },
] as const;

/** Logged-in menu of the landing header: avatar + first name (avatar only below `sm`) opening the account links. */
export function NavUserMenu({
  name,
  image,
  isAdmin,
}: {
  name: string;
  image?: string | null;
  isAdmin: boolean;
}) {
  const t = useTranslations("nav");
  const logout = useLogout();
  const firstName = name.trim().split(/\s+/)[0] ?? name;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        data-track="nav-user-menu"
        aria-label={`${t("userMenu")}: ${name}`}
        className="inline-flex h-9 shrink-0 items-center gap-2 rounded-full p-0 text-sm font-medium text-white outline-none transition-colors hover:bg-white/15 focus-visible:ring-2 focus-visible:ring-ring sm:pr-3"
      >
        <UserAvatar name={name} image={image} className="size-9 ring-2 ring-white/70" />
        <span className="max-w-24 truncate max-sm:hidden">{firstName}</span>
        <ChevronDown className="size-4 max-sm:hidden" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto min-w-48">
        {items.map((item) => (
          <DropdownMenuItem
            key={item.href}
            data-track={item.track}
            render={<Link href={item.href} />}
          >
            {t(item.key)}
          </DropdownMenuItem>
        ))}
        {isAdmin && (
          <DropdownMenuItem data-track="nav-menu-admin" render={<Link href="/admin" />}>
            {t("admin")}
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem data-track="nav-menu-logout" onClick={logout}>
          <LogOut aria-hidden />
          {t("logout")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
