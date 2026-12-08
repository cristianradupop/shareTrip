import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { buttonVariants } from "@/components/ui/button";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("errors"))("notFoundTitle") };
}

/** 404 for unknown URLs and for every `notFound()` call (unknown trip, organizer, ...). */
export default async function NotFound() {
  const t = await getTranslations("errors");
  return (
    <main className="mx-3 mt-3 flex flex-1 flex-col items-center justify-center gap-4 rounded-[2rem] bg-card px-6 py-16 text-center sm:mx-auto sm:mt-4 sm:w-full sm:max-w-xl">
      <p className="font-serif text-6xl text-muted-foreground">404</p>
      <h1 className="text-2xl font-semibold">{t("notFoundTitle")}</h1>
      <p className="text-sm text-muted-foreground">{t("notFoundBody")}</p>
      <Link href="/" className={buttonVariants()}>
        {t("home")}
      </Link>
    </main>
  );
}
