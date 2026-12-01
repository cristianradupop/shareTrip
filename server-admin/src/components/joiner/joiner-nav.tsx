"use client";

import { ArrowUpRight, Bell, Compass, LayoutDashboard, LogOut, Menu, MessageCircle, Plane, Settings, UserRound, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { ProfileStrengthCard } from "@/components/joiner/profile-strength-card";
import { Logo } from "@/components/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { LogoutButton, UserAvatar, useLogout } from "@/components/user-menu";
import { badgeLabel } from "@/lib/joiner";
import { cn } from "@/lib/utils";

const items = [
  { href: "/joiner", label: "Dashboard", icon: LayoutDashboard },
  { href: "/joiner/trips", label: "My Trips", icon: Plane },
  { href: "/joiner/requests", label: "My Requests", icon: Compass },
  { href: "/joiner/messages", label: "Messages", icon: MessageCircle },
  { href: "/joiner/profile", label: "My Profile", icon: UserRound },
  { href: "/joiner/settings", label: "Settings", icon: Settings },
];

function NavItems({ onNavigate, messages = 0 }: { onNavigate?: () => void; messages?: number }) {
  const messagesBadge = badgeLabel(messages);
  const pathname = usePathname();
  const logout = useLogout();

  return (
    <nav aria-label="Joiner navigation" className="flex flex-1 flex-col gap-1">
      {items.map(({ href, label, icon: Icon }) => {
        const active = href === "/joiner" ? pathname === href : pathname.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex items-center gap-3 rounded-full px-4 py-3 text-sm font-medium transition-colors",
              active ? "bg-primary text-primary-foreground" : "text-sidebar-foreground/65 hover:bg-primary/10 hover:text-sidebar-foreground",
            )}
          >
            <Icon className="size-5" /> {label}
            {href === "/joiner/messages" && messagesBadge && (
              <span
                aria-label={`${messages} unread messages`}
                className={cn(
                  "ml-auto rounded-full px-2 py-0.5 text-xs font-semibold",
                  active ? "bg-primary-foreground text-primary" : "bg-primary text-primary-foreground",
                )}
              >
                {messagesBadge}
              </span>
            )}
          </Link>
        );
      })}
      <div aria-hidden className="mx-4 my-2 h-px bg-sidebar-border" />
      <Link
        href="/#trips"
        onClick={onNavigate}
        className="flex items-center gap-3 rounded-full px-4 py-3 text-sm font-medium text-sidebar-foreground/65 transition-colors hover:bg-primary/10 hover:text-sidebar-foreground"
      >
        <ArrowUpRight className="size-5" /> Discover trips
      </Link>
      <button
        type="button"
        onClick={() => void logout()}
        className="flex items-center gap-3 rounded-full px-4 py-3 text-left text-sm font-medium text-sidebar-foreground/65 transition-colors hover:bg-primary/10 hover:text-sidebar-foreground"
      >
        <LogOut className="size-5" /> Logout
      </button>
    </nav>
  );
}

export function JoinerShell({
  user,
  profile,
  counts = { messages: 0, notifications: 0 },
  children,
}: {
  user: { name: string; firstName: string; username: string | null; image: string | null };
  profile: { percent: number; complete: boolean };
  counts?: { messages: number; notifications: number };
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const messagesBadge = badgeLabel(counts.messages);
  const notificationsBadge = badgeLabel(counts.notifications);

  return (
    <div className="mx-auto w-full max-w-[1920px] md:flex md:gap-4 md:p-4">
      <aside className="sticky top-4 hidden h-[calc(100vh-2rem)] w-72 shrink-0 flex-col gap-7 rounded-[2rem] bg-sidebar p-5 text-sidebar-foreground ring-1 ring-sidebar-border md:flex">
        <Logo className="px-2 pt-1 [&_span_span]:text-primary" href="/" />
        <Link href="/joiner/profile" aria-label="Open My Profile" className="flex items-center gap-3 rounded-[1.25rem] bg-primary/8 p-3">
          <UserAvatar name={user.name} image={user.image} className="size-11 ring-2 ring-white/10" />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{user.name}</p>
            <p className="truncate text-xs text-sidebar-foreground/55">{user.username ? `@${user.username}` : "Traveler account"}</p>
          </div>
        </Link>
        <NavItems messages={counts.messages} />
        <ProfileStrengthCard percent={profile.percent} complete={profile.complete} />
      </aside>

      <div className="sticky top-0 z-30 m-3 rounded-[1.5rem] bg-sidebar text-sidebar-foreground ring-1 ring-sidebar-border md:hidden">
        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <Logo href="/" />
          <div className="flex items-center gap-2">
            <Link href="/joiner/profile" aria-label="My Profile">
              <UserAvatar name={user.name} image={user.image} className="size-9 ring-2 ring-white/15" />
            </Link>
            <Button
              variant="ghost"
              size="icon"
              aria-label={open ? "Close navigation menu" : "Open navigation menu"}
              aria-expanded={open}
              aria-controls="joiner-mobile-navigation"
              className="rounded-full hover:bg-primary/10 hover:text-sidebar-foreground"
              onClick={() => setOpen((value) => !value)}
            >
              {open ? <X /> : <Menu />}
            </Button>
          </div>
        </div>
        {open && (
          <div id="joiner-mobile-navigation" className="flex flex-col border-t border-sidebar-border p-4">
            <NavItems onNavigate={() => setOpen(false)} messages={counts.messages} />
            <div className="mt-4">
              <ProfileStrengthCard percent={profile.percent} complete={profile.complete} onNavigate={() => setOpen(false)} />
            </div>
          </div>
        )}
      </div>

      <div className="min-w-0 flex-1 md:rounded-[2rem] md:bg-card md:ring-1 md:ring-border">
        <header className="flex items-center justify-between gap-3 px-5 pt-4 md:px-8 md:pt-6">
          <div>
            <p className="text-xs font-medium uppercase tracking-[0.18em] text-muted-foreground">Traveler workspace</p>
            <p className="mt-1 font-medium">Welcome back, {user.firstName}</p>
          </div>
          <div className="header-right flex items-center gap-2 sm:gap-3">
            {/* Messages Icon Button */}
            <Link
              href="/joiner/messages"
              className="relative inline-flex size-8 items-center justify-center rounded-full hover:bg-muted"
              title="Messages"
              aria-label="Messages"
            >
              <MessageCircle className="size-5" />
              {messagesBadge && (
                <span className="messages-badge absolute -right-0.5 -top-0.5 flex size-5 items-center justify-center rounded-full bg-primary text-[10px] font-semibold text-primary-foreground ring-2 ring-card">
                  {messagesBadge}
                </span>
              )}
            </Link>

            {/* Notifications Icon Button */}
            <Button
              variant="ghost"
              size="icon"
              className="relative rounded-full hover:bg-muted"
              title="Notifications"
              aria-label="Notifications"
            >
              <Bell className="size-5" />
              {notificationsBadge && (
                <span className="notifications-badge absolute -right-0.5 -top-0.5 flex size-5 items-center justify-center rounded-full bg-primary text-[10px] font-semibold text-primary-foreground ring-2 ring-card">
                  {notificationsBadge}
                </span>
              )}
            </Button>

            <div aria-hidden className="hidden h-6 w-px bg-border sm:block" />
            
            <ThemeToggle className="rounded-full" />
            <Link href="/joiner/profile" aria-label="Open My Profile" className="hidden items-center gap-2 rounded-full p-1 pr-3 hover:bg-muted sm:flex">
              <UserAvatar name={user.name} image={user.image} className="size-9" />
              <span className="max-w-32 truncate text-sm font-medium">{user.name}</span>
            </Link>
            <LogoutButton className="h-9 rounded-full px-4 max-sm:hidden" />
          </div>
        </header>
        <main className="px-4 pb-12 pt-6 sm:px-6 md:px-8 md:pt-8">{children}</main>
      </div>
    </div>
  );
}
