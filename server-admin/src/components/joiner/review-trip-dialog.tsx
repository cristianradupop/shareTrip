"use client";

// "Leave a review" on a finished trip card: opens the same rating form as the trip detail page, in a dialog.
import { Star } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { RateOrganizerForm } from "@/components/ratings/rate-organizer-form";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export function ReviewTripDialog({
  tripId,
  destination,
  organizerName,
}: {
  tripId: string;
  destination: string;
  organizerName: string;
}) {
  const t = useTranslations("joiner.card");
  const tj = useTranslations("joiner");
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        data-track="joiner-trip-review"
        onClick={() => setOpen(true)}
        className="inline-flex h-11 items-center justify-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/10 px-5 text-sm font-semibold text-amber-700 transition-colors hover:bg-amber-500/20 dark:text-amber-300"
      >
        <Star className="size-4 fill-current" aria-hidden />
        {t("leaveReview")}
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{destination}</DialogTitle>
            <DialogDescription>{tj("organizedBy", { name: organizerName })}</DialogDescription>
          </DialogHeader>
          {open && <RateOrganizerForm tripId={tripId} organizerName={organizerName} onSubmitted={() => setOpen(false)} />}
        </DialogContent>
      </Dialog>
    </>
  );
}
