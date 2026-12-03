"use client";

import { Mail, Phone } from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useConsent } from "@/components/consent/consent-provider";
import { SocialLinks } from "@/components/contact/social-links";
import { LanguageSwitcher } from "@/components/language-switcher";
import { Logo } from "@/components/logo";
import { CONTACT_EMAIL, CONTACT_PHONE, CONTACT_PHONE_HREF } from "@/lib/contact-info";
import { cn } from "@/lib/utils";

const LINK = "underline-offset-4 transition-colors hover:text-coral hover:underline";

// A warm charcoal block under every page, with a slow, muted wordmark marquee.
export function SiteFooter() {
  const { openSettings } = useConsent();
  const t = useTranslations("footer");
  const words = [t("wordExplore"), t("wordPlan"), t("wordTravelTogether")];
  return (
    <footer className="mx-auto w-full max-w-[1920px] px-3 py-3 sm:px-4 sm:py-4">
      <div className="overflow-hidden rounded-[2rem] bg-charcoal text-ink-foreground">
        <div className="grid gap-10 px-7 pt-10 sm:grid-cols-2 sm:px-10 lg:grid-cols-[1.6fr_1.4fr_1fr_1fr]">
          <div>
            <Logo className="[&_span]:text-ink-foreground [&_span_span]:text-primary" />
            <p className="mt-3 mb-5 max-w-xs text-sm text-ink-foreground/70">{t("tagline")}</p>
            <SocialLinks track="footer" className="bg-white/10 text-ink-foreground hover:bg-coral hover:text-charcoal" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-medium text-coral">{t("getInTouch")}</p>
            <ul className="mt-3 space-y-2 text-sm text-ink-foreground/70">
              <li>
                <a href={`tel:${CONTACT_PHONE_HREF}`} data-track="footer-phone" className={cn(LINK, "inline-flex items-center gap-2")}>
                  <Phone aria-hidden className="size-4 shrink-0 text-coral" /> {CONTACT_PHONE}
                </a>
              </li>
              <li>
                <a href={`mailto:${CONTACT_EMAIL}`} data-track="footer-email" className={cn(LINK, "inline-flex items-center gap-2 break-all")}>
                  <Mail aria-hidden className="size-4 shrink-0 text-coral" /> {CONTACT_EMAIL}
                </a>
              </li>
            </ul>
            <p className="mt-4 text-sm text-ink-foreground/70">{t("builtFor")}</p>
          </div>
          <div>
            <p className="text-sm font-medium text-coral">{t("explore")}</p>
            <ul className="mt-3 space-y-2 text-sm text-ink-foreground/70">
              {(["home", "about", "contact"] as const).map((key) => (
                <li key={key}>
                  <Link href={`/#${key}`} data-track={`footer-${key}`} className={LINK}>
                    {t(key)}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <nav aria-label={t("legal")}>
            <p className="text-sm font-medium text-coral">{t("legal")}</p>
            <ul className="mt-3 space-y-2 text-sm text-ink-foreground/70">
              <li>
                <Link href="/privacy" data-track="footer-privacy" className={LINK}>
                  {t("privacy")}
                </Link>
              </li>
              <li>
                <button type="button" data-track="footer-cookie-settings" onClick={openSettings} className={LINK}>
                  {t("cookieSettings")}
                </button>
              </li>
              <li>
                <Link href="/open-source" data-track="footer-open-source" className={LINK}>
                  {t("openSource")}
                </Link>
              </li>
            </ul>
          </nav>
        </div>

        <div aria-hidden className="mt-10 overflow-hidden pb-4 select-none">
          <div className="flex w-max animate-marquee">
            {[0, 1].map((copy) => (
              <div key={copy} className="flex shrink-0 items-center">
                {[...words, ...words].map((w, i) => (
                  <span
                    key={i}
                    className="flex items-center gap-8 pr-8 text-6xl leading-[1.15] font-semibold tracking-tight whitespace-nowrap text-coral/15 sm:text-8xl"
                  >
                    {w}
                    <span className="text-coral/30">✱</span>
                  </span>
                ))}
              </div>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 px-7 py-5 text-xs text-ink-foreground/60 sm:px-10">
          <span>{t("copyright", { year: String(new Date().getFullYear()) })}</span>
          <div className="flex items-center gap-3">
            <span>{t("photos")}</span>
            <LanguageSwitcher variant="footer" />
          </div>
        </div>
      </div>
    </footer>
  );
}
