import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/auth/login-form";
import { safeNext } from "@/lib/safe-next";
import { getSession } from "@/lib/session";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("auth.meta"))("login") };
}

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { next, reset } = await searchParams;
  const t = await getTranslations("auth.login");
  const tv = await getTranslations("validation");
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
      {reset === "1" && (
        <p className="mb-6 rounded-xl bg-muted px-4 py-3 text-sm" role="status">
          {tv("passwordResetDone")}
        </p>
      )}
      <LoginForm next={typeof next === "string" ? next : undefined} />
    </>
  );
}
