import { useTranslations } from "next-intl";
import Link from "next/link";

export function InvalidResetLink() {
  const t = useTranslations();
  return (
    <div className="space-y-4">
      <p className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive" role="alert">
        {t("validation.resetLinkInvalid")}
      </p>
      <Link href="/forgot-password" data-track="reset-request-new-link" className="block text-center text-sm font-medium text-primary hover:underline">
        {t("auth.reset.requestNew")}
      </Link>
    </div>
  );
}
