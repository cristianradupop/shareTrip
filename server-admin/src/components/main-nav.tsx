import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { ArrowBadge } from "@/components/arrow-badge";
import { LanguageSwitcher } from "@/components/language-switcher";
import { Logo } from "@/components/logo";
import { MainNavMobile } from "@/components/main-nav-mobile";
import { NavUserMenu } from "@/components/nav-user-menu";
import { ThemeToggle } from "@/components/theme-toggle";
import { getSession } from "@/lib/session";

const links = [
  { href: "/#home", key: "home" },
  { href: "/#about", key: "about" },
  { href: "/#contact", key: "contact" },
] as const;

/** Top row of the landing hero: sits on the photo, white text, no box of its own. */
export async function MainNav() {
  const [session, t] = await Promise.all([getSession(), getTranslations("nav")]);
  const user = session?.user;

  return (
    <header className="relative z-20 px-5 pt-5 sm:px-8 sm:pt-7">
      <div className="flex items-center justify-between gap-4">
        <Logo className="text-white [&_span_span]:text-white max-sm:[&>span]:sr-only" />

        <nav className="hidden items-center gap-1 rounded-full bg-white/10 p-1 text-sm font-medium text-white/85 ring-1 ring-white/15 backdrop-blur-md md:flex">
          {links.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              data-track={`nav-${l.key}`}
              className="rounded-full px-4 py-1.5 transition-colors hover:bg-white hover:text-ink"
            >
              {t(l.key)}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-1 sm:gap-2">
          <MainNavMobile label={t("menu")} links={links.map((l) => ({ ...l, text: t(l.key) }))} />
          <LanguageSwitcher variant="header" />
          <ThemeToggle className="rounded-full text-white hover:bg-white/15 hover:text-white" />
          {user ? (
            <NavUserMenu name={user.name} image={user.image} isAdmin={user.role === "admin"} />
          ) : (
            <Link
              href="/login"
              data-track="nav-login"
              className="group inline-flex h-11 items-center gap-3 rounded-full bg-white py-1 pl-5 pr-1 text-sm font-semibold text-ink shadow-lg shadow-black/20 transition-colors hover:bg-white/90"
            >
              <span>
                {t.rich("loginOrSignUp", {
                  extra: (chunks) => <span className="max-sm:hidden">{chunks}</span>,
                })}
              </span>
              <ArrowBadge direction="right" className="size-9" />
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
