"use client";

import { Check, Link2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";

/** Copies the absolute public link of a trip to the clipboard and says "Copied!" for 2 seconds. */
export function CopyInviteButton({ tripId }: { tripId: string }) {
  const t = useTranslations("organizer.dashboard.requests");
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/trips/${tripId}`);
    } catch {
      return; // clipboard blocked: nothing was copied, so no "Copied!"
    }
    setCopied(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 2000);
  }

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        data-track="org-copy-invite"
        className="h-auto max-w-full whitespace-normal py-1.5 text-left"
        onClick={() => void copy()}
      >
        {copied ? <Check aria-hidden /> : <Link2 aria-hidden />}
        {copied ? t("copied") : t("copyInvite")}
      </Button>
      <span className="sr-only" aria-live="polite">
        {copied ? t("copied") : ""}
      </span>
    </>
  );
}
