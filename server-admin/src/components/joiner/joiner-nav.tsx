"use client";

import { ArrowUpRight, Bell, Compass, LayoutDashboard, LogOut, Menu, MessageCircle, Plane, Settings, UserRound, X } from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { ProfileStrengthCard } from "@/components/joiner/profile-strength-card";
import { LanguageSwitcher } from "@/components/language-switcher";
import { Logo } from "@/components/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { LogoutButton, UserAvatar, useLogout } from "@/components/user-menu";
import { badgeLabel } from "@/lib/joiner";
import { cn } from "@/lib/utils";

const items = [
  { href: "/joiner", key: "dashboard", icon: LayoutDashboard },
  { href: "/joiner/trips", key: "trips", icon: Plane },
  { href: "/joiner/requests", key: "requests", icon: Compass },
  { href: "/joiner/messages", key: "messages", icon: MessageCircle },
  { href: "/joiner/profile", key: "profile", icon: UserRound },
  { href: "/joiner/settings", key: "settings", icon: Settings },
] as const;

function NavItems({ onNavigate, messages = 0 }: { onNavigate?: () => void; messages?: number }) {
  const t = useTranslations("joiner.nav");
  const tNav = useTranslations("nav");
  const messagesBadge = badgeLabel(messages);
  const pathname = usePathname();
  const logout = useLogout();

  return (
    <nav aria-label={t("label")} className="flex flex-1 flex-col gap-1">
      {items.map(({ href, key, icon: Icon }) => {
        const active = href === "/joiner" ? pathname === href : pathname.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            data-track={`joiner-nav-${key}`}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex items-center gap-3 rounded-full px-4 py-3 text-sm font-medium transition-colors",
              active ? "bg-primary text-primary-foreground" : "text-sidebar-foreground/65 hover:bg-primary/10 hover:text-sidebar-foreground",
            )}
          >
            <Icon className="size-5" /> {t(key)}
            {href === "/joiner/messages" && messagesBadge && (
              <span
                aria-label={t("unread", { count: messages })}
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
        data-track="joiner-nav-discover"
        onClick={onNavigate}
        className="flex items-center gap-3 rounded-full px-4 py-3 text-sm font-medium text-sidebar-foreground/65 transition-colors hover:bg-primary/10 hover:text-sidebar-foreground"
      >
        <ArrowUpRight className="size-5" /> {t("discover")}
      </Link>
      <button
        type="button"
        data-track="joiner-nav-logout"
        onClick={() => void logout()}
        className="flex items-center gap-3 rounded-full px-4 py-3 text-left text-sm font-medium text-sidebar-foreground/65 transition-colors hover:bg-primary/10 hover:text-sidebar-foreground"
      >
        <LogOut className="size-5" /> {tNav("logout")}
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
  const t = useTranslations("joiner.nav");
  const tNav = useTranslations("nav");
  const [open, setOpen] = useState(false);
  const messagesBadge = badgeLabel(counts.messages);
  const notificationsBadge = badgeLabel(counts.notifications);

  return (
    <div className="mx-auto w-full max-w-[1920px] md:flex md:gap-4 md:p-4">
      <aside className="sticky top-4 hidden h-[calc(100vh-2rem)] w-72 shrink-0 flex-col gap-7 rounded-[2rem] bg-sidebar p-5 text-sidebar-foreground ring-1 ring-sidebar-border md:flex">
        <Logo className="px-2 pt-1 [&_span_span]:text-primary" href="/" />
        <Link href="/joiner/profile" data-track="joiner-sidebar-profile" aria-label={t("openProfile")} className="flex items-center gap-3 rounded-[1.25rem] bg-primary/8 p-3">
          <UserAvatar name={user.name} image={user.image} className="size-11 ring-2 ring-white/10" />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">{user.name}</p>
            <p className="truncate text-xs text-sidebar-foreground/55">{user.username ? `@${user.username}` : t("travelerAccount")}</p>
          </div>
        </Link>
        <NavItems messages={counts.messages} />
        {/* Shown only while there is something left to fill in: at 100% it has no action and cannot be dismissed. */}
        {!profile.complete && <ProfileStrengthCard percent={profile.percent} />}
      </aside>

      <div className="sticky top-0 z-30 m-3 rounded-[1.5rem] bg-sidebar text-sidebar-foreground ring-1 ring-sidebar-border md:hidden">
        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <Logo href="/" />
          <div className="flex items-center gap-2">
            <Link href="/joiner/profile" data-track="joiner-mobile-profile" aria-label={tNav("myProfile")}>
              <UserAvatar name={user.name} image={user.image} className="size-9 ring-2 ring-white/15" />
            </Link>
            <Button
              variant="ghost"
              size="icon"
              data-track="joiner-menu-toggle"
              aria-label={open ? t("closeMenu") : t("openMenu")}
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
            {!profile.complete && (
              <div className="mt-4">
                <ProfileStrengthCard percent={profile.percent} onNavigate={() => setOpen(false)} />
              </div>
            )}
          </div>
        )}
      </div>

      <div className="min-w-0 flex-1 md:rounded-[2rem] md:bg-card md:ring-1 md:ring-border">
        <header className="flex items-center justify-between gap-3 px-5 pt-4 md:px-8 md:pt-6">
          <div className="min-w-0">
            <p className="truncate text-xs font-medium uppercase tracking-[0.18em] text-muted-foreground">{t("workspace")}</p>
            <p className="mt-1 truncate font-medium">{t("welcome", { name: user.firstName })}</p>
          </div>
          <div className="header-right flex shrink-0 items-center gap-1 sm:gap-3">
            {/* Messages Icon Button */}
            <Link
              href="/joiner/messages"
              data-track="joiner-header-messages"
              className="relative inline-flex size-8 shrink-0 items-center justify-center rounded-full hover:bg-muted"
              title={t("messages")}
              aria-label={t("messages")}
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
              data-track="joiner-header-notifications"
              className="relative rounded-full hover:bg-muted"
              title={t("notifications")}
              aria-label={t("notifications")}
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
            <LanguageSwitcher variant="light" />
            <Link href="/joiner/profile" data-track="joiner-header-profile" aria-label={t("openProfile")} className="hidden items-center gap-2 rounded-full p-1 pr-3 hover:bg-muted sm:flex">
              <UserAvatar name={user.name} image={user.image} className="size-9" />
              <span className="max-w-32 truncate text-sm font-medium">{user.name}</span>
            </Link>
            <LogoutButton className="h-9 rounded-full px-4 max-sm:hidden">
              <LogOut className="size-4" /> {tNav("logout")}
            </LogoutButton>
          </div>
        </header>
        <main className="px-4 pb-12 pt-6 sm:px-6 md:px-8 md:pt-8">{children}</main>
      </div>
    </div>
  );
}
