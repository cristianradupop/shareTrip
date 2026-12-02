"use client";

import { Check, Copy } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

/** Copies the address to the clipboard; if that is unavailable, falls back to opening the mail app. */
export function CopyEmailButton({ email }: { email: string }) {
  const t = useTranslations("home");
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(email);
    } catch {
      window.location.href = `mailto:${email}`;
      return;
    }
    setCopied(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 2000);
  }

  return (
    <>
      <button
        type="button"
        onClick={copy}
        data-track="contact-copy-email"
        className="inline-flex h-12 max-w-full items-center gap-2.5 rounded-full bg-white px-6 text-sm font-semibold text-ink transition-colors hover:bg-white/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
      >
        {copied ? <Check aria-hidden className="size-4 shrink-0 text-primary" /> : <Copy aria-hidden className="size-4 shrink-0 text-primary" />}
        <span>{copied ? t("copied") : t("copyEmail")}</span>
      </button>
      <span className="sr-only" aria-live="polite">
        {copied ? t("copied") : ""}
      </span>
    </>
  );
}
