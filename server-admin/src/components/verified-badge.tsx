import { BadgeCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

/** Small "Verified user" mark. Renders nothing for anyone who is not verified. */
export function VerifiedBadge({ verified, className }: { verified: boolean; className?: string }) {
  const t = useTranslations("card");
  if (!verified) return null;
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400", className)}>
      <BadgeCheck className="size-3.5" aria-hidden="true" />
      {t("verifiedUser")}
    </span>
  );
}
