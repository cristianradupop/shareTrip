import { BadgeCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

/**
 * Small "Verified user" mark. Renders nothing for anyone who is not verified. Its tooltip says what the badge
 * does and does not mean (automated document checks, not a guarantee of identity or conduct).
 */
export function VerifiedBadge({ verified, className }: { verified: boolean; className?: string }) {
  const t = useTranslations("card");
  if (!verified) return null;
  return (
    <span
      title={t("verifiedUserHint")}
      className={cn("inline-flex shrink-0 items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400", className)}
    >
      <BadgeCheck className="size-3.5" aria-hidden="true" />
      {t("verifiedUser")}
    </span>
  );
}
