import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { SignUpForm } from "@/components/auth/signup-form";
import { safeNext } from "@/lib/safe-next";
import { getSession } from "@/lib/session";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("auth.meta"))("signup") };
}

export default async function SignUpPage({ searchParams }: PageProps<"/signup">) {
  const { next } = await searchParams;
  const t = await getTranslations("auth.signup");
  // Already signed in (also right after the form signs in and refreshes): go where the visitor was heading.
  const session = await getSession();
  if (session) {
    const home = (session.user as { role?: string }).role === "admin" ? "/admin" : "/";
    redirect(safeNext(typeof next === "string" ? next : undefined) ?? home);
  }

  return (
    <>
      <h1 className="mb-2 text-4xl font-semibold tracking-tight">{t("heading")}</h1>
      <p className="mb-8 text-muted-foreground">{t("subheading")}</p>
      <SignUpForm next={typeof next === "string" ? next : undefined} />
    </>
  );
}
