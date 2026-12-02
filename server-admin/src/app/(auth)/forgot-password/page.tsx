import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("auth.meta"))("forgot") };
}

export default async function ForgotPasswordPage() {
  const t = await getTranslations("auth.forgot");
  return (
    <>
      <h1 className="mb-2 text-4xl font-semibold tracking-tight">{t("heading")}</h1>
      <p className="mb-8 text-muted-foreground">{t("body")}</p>
      <ForgotPasswordForm />
    </>
  );
}
