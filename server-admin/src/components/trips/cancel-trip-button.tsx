"use client";

import { Ban } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { clientFetch } from "@/lib/client-api";

/** Organizer-only: cancels an upcoming trip after a confirmation. Pending requests are declined server-side. */
export function CancelTripButton({ tripId, destination }: { tripId: string; destination: string }) {
  const t = useTranslations("organizer.cancelTrip");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  function cancel() {
    setOpen(false);
    startTransition(async () => {
      const result = await clientFetch(`/api/trips/${tripId}/cancel`, { method: "POST" });
      if (result.ok) {
        toast.success(t("done"));
        router.refresh();
      } else {
        toast.error(result.error);
      }
    });
  }

  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        disabled={pending}
        className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
        aria-label={t("aria", { destination })}
        data-track="org-trip-cancel"
        onClick={() => setOpen(true)}
      >
        <Ban aria-hidden /> {t("button")}
      </Button>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("title")}</AlertDialogTitle>
            <AlertDialogDescription>{t("description", { destination })}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-track="org-trip-cancel-keep">{t("keep")}</AlertDialogCancel>
            <AlertDialogAction variant="destructive" data-track="org-trip-cancel-confirm" onClick={cancel}>
              {t("confirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
