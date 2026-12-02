"use client";

import { Globe } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { isLocale, languageItemLabel, LOCALES, LOCALE_LABELS, localeCookie } from "@/i18n/config";
import { cn } from "@/lib/utils";

/**
 * Globe + current code with a menu of the 7 languages. The pick is stored in a functional cookie and the
 * page re-renders in place. Only the trigger carries `data-track`; the items are neither links nor buttons,
 * so the chosen language is never logged.
 */
export function LanguageSwitcher({ variant }: { variant: "header" | "footer" | "light" }) {
  const t = useTranslations("language");
  const router = useRouter();
  const current = useLocale();
  const code = isLocale(current) ? LOCALE_LABELS[current].code : current.toUpperCase();

  function pick(value: string) {
    if (!isLocale(value) || value === current) return;
    document.cookie = localeCookie(value, location.protocol === "https:");
    router.refresh();
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        data-track="language-switcher"
        aria-label={`${t("change")} (${code})`}
        className={cn(
          "inline-flex shrink-0 items-center gap-1.5 rounded-full text-sm font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
          variant === "header" && "h-9 px-2.5 text-white hover:bg-white/15 sm:px-3",
          variant === "footer" && "h-8 px-2 text-ink-foreground/70 hover:text-ink-foreground",
          variant === "light" && "h-9 px-2 text-foreground hover:bg-muted sm:px-2.5",
        )}
      >
        <Globe className="size-4" aria-hidden />
        <span aria-hidden>{code}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        side={variant === "footer" ? "top" : "bottom"}
        className="w-auto min-w-40"
      >
        <DropdownMenuRadioGroup value={current} onValueChange={pick}>
          {LOCALES.map((locale) => (
            <DropdownMenuRadioItem key={locale} value={locale} lang={locale}>
              {languageItemLabel(locale)}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
