"use client";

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

export function CancelRequestButton({ tripId, destination }: { tripId: string; destination: string }) {
  const t = useTranslations("joiner.cancel");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  function cancel() {
    setOpen(false);
    startTransition(async () => {
      const result = await clientFetch(`/api/trips/${tripId}/request`, { method: "DELETE" });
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
        className="rounded-full text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
        data-track="joiner-request-cancel"
        onClick={() => setOpen(true)}
      >
        {t("button")}
      </Button>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("title")}</AlertDialogTitle>
            <AlertDialogDescription>{t("description", { destination })}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-track="joiner-request-cancel-keep">{t("keep")}</AlertDialogCancel>
            <AlertDialogAction variant="destructive" data-track="joiner-request-cancel-confirm" onClick={cancel}>
              {t("confirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
