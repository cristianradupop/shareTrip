"use client";

import { Star } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import type { RateTripResponse } from "server-app/shared";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { clientFetch } from "@/lib/client-api";
import { cn } from "@/lib/utils";

const COMMENT_MAX = 500;

/** Star picker plus optional comment; one rating per trip, so it is replaced by a read-only view after submitting. */
export function RateOrganizerForm({
  tripId,
  organizerName,
  onSubmitted,
}: {
  tripId: string;
  organizerName: string;
  /** e.g. closes the review dialog on the joiner trip card. */
  onSubmitted?: () => void;
}) {
  const t = useTranslations("rating");
  const router = useRouter();
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState("");
  const [pending, startTransition] = useTransition();

  function submit() {
    if (stars < 1) {
      toast.error(t("form.choose"));
      return;
    }
    startTransition(async () => {
      const result = await clientFetch<RateTripResponse>(`/api/trips/${tripId}/rating`, { json: { stars, comment } });
      if (result.ok) {
        toast.success(t("form.thanks"));
        onSubmitted?.();
        router.refresh();
      } else {
        toast.error(result.error);
      }
    });
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">{t("form.prompt", { name: organizerName })}</p>
      <div role="radiogroup" aria-label={t("form.group")} className="flex gap-1">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={stars === n}
            aria-label={t("stars", { count: n })}
            data-track={`rate-star-${n}`}
            disabled={pending}
            onClick={() => setStars(n)}
            className="rounded-md p-1 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <Star className={cn("size-7", n <= stars ? "fill-amber-500 text-amber-500" : "text-muted-foreground")} />
          </button>
        ))}
      </div>
      <Textarea
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        maxLength={COMMENT_MAX}
        disabled={pending}
        placeholder={t("form.commentPlaceholder")}
        aria-label={t("form.comment")}
      />
      <Button type="button" className="rounded-full" data-track="rate-submit" disabled={pending || stars < 1} onClick={submit}>
        {t("form.submit")}
      </Button>
    </div>
  );
}
