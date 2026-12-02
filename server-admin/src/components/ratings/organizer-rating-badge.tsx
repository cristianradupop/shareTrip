import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { INTL_LOCALE, type Locale } from "@/i18n/config";
import { formatAverage } from "@/lib/rating";
import { cn } from "@/lib/utils";

/** Organizer score next to a name. With `organizerId` it links to the public organizer page. */
export function OrganizerRatingBadge({
  averageRating,
  count,
  size = "sm",
  organizerId,
  className,
}: {
  averageRating: number | null;
  count: number;
  size?: "sm" | "md";
  organizerId?: string;
  className?: string;
}) {
  const t = useTranslations("rating");
  const locale = useLocale();
  const classes = cn(
    "inline-flex shrink-0 items-center whitespace-nowrap font-medium",
    size === "sm" ? "text-xs" : "text-sm",
    count === 0 ? "text-muted-foreground" : "text-amber-600 dark:text-amber-400",
    organizerId && "hover:underline",
    className,
  );
  const label =
    count === 0 || averageRating === null
      ? t("newOrganizer")
      : t("label", { average: formatAverage(averageRating, INTL_LOCALE[locale as Locale]), count });
  if (!organizerId) return <span className={classes}>{label}</span>;
  return (
    <Link href={`/organizers/${organizerId}`} prefetch={false} className={classes}>
      {label}
    </Link>
  );
}
