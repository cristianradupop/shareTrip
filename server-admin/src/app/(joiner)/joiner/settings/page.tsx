import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ChangePasswordForm } from "@/components/profile/change-password-form";
import { requireUser } from "@/lib/session";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("joiner.meta"))("settings") };
}

export default async function JoinerSettingsPage() {
  await requireUser();
  const t = await getTranslations("joiner.settings");

  return (
    <div className="space-y-6">
      <header>
        <p className="text-sm font-medium text-primary">{t("eyebrow")}</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight sm:text-4xl">{t("title")}</h1>
      </header>
      <section className="max-w-md space-y-4 rounded-2xl border bg-card p-5">
        <div>
          <h2 className="font-medium">{t("passwordTitle")}</h2>
          <p className="text-sm text-muted-foreground">{t("passwordHint")}</p>
        </div>
        <ChangePasswordForm />
      </section>
    </div>
  );
}
