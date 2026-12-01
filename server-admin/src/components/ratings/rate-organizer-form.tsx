"use client";

import { Star } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import type { RateTripResponse } from "server-app/shared";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { clientFetch } from "@/lib/client-api";
import { cn } from "@/lib/utils";

const COMMENT_MAX = 500;

/** Star picker plus optional comment; one rating per trip, so it is replaced by a read-only view after submitting. */
export function RateOrganizerForm({ tripId, organizerName }: { tripId: string; organizerName: string }) {
  const router = useRouter();
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState("");
  const [pending, startTransition] = useTransition();

  function submit() {
    if (stars < 1) {
      toast.error("Choose a star rating first");
      return;
    }
    startTransition(async () => {
      const result = await clientFetch<RateTripResponse>(`/api/trips/${tripId}/rating`, { json: { stars, comment } });
      if (result.ok) {
        toast.success("Thanks for your review");
        router.refresh();
      } else {
        toast.error(result.error);
      }
    });
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">How was your trip with {organizerName}? You can rate once.</p>
      <div role="radiogroup" aria-label="Rating" className="flex gap-1">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={stars === n}
            aria-label={`${n} star${n === 1 ? "" : "s"}`}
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
        placeholder="Add a comment (optional)"
        aria-label="Comment"
      />
      <Button type="button" className="rounded-full" disabled={pending || stars < 1} onClick={submit}>
        Submit review
      </Button>
    </div>
  );
}
