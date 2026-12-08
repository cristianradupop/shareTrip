"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button, buttonVariants } from "@/components/ui/button";

/**
 * Fallback for an unexpected error while rendering a page (the root layout, nav and footer stay).
 * In production the message is generic; only the digest is shown, to match the server log line.
 */
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  const t = useTranslations("errors");
  const digest = error instanceof Error ? (error as Error & { digest?: string }).digest : undefined;
  return (
    <main className="mx-3 mt-3 flex flex-1 flex-col items-center justify-center gap-4 rounded-[2rem] bg-card px-6 py-16 text-center sm:mx-auto sm:mt-4 sm:w-full sm:max-w-xl">
      <h1 className="text-2xl font-semibold">{t("errorTitle")}</h1>
      <p className="text-sm text-muted-foreground">{t("errorBody")}</p>
      <div className="flex gap-2">
        <Button onClick={() => retry()}>{t("retry")}</Button>
        <Link href="/" className={buttonVariants({ variant: "outline" })}>
          {t("home")}
        </Link>
      </div>
      {digest && <p className="font-mono text-xs text-muted-foreground">{t("code", { digest })}</p>}
    </main>
  );
}
