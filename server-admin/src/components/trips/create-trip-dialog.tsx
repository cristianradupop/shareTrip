"use client";

import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { TripFormDialog } from "@/components/trips/trip-form-dialog";
import { Button } from "@/components/ui/button";
import type { TripFormInput, TripInput } from "server-app/shared";
import { trackInteraction } from "@/lib/analytics";
import { clientFetch } from "@/lib/client-api";
import { toTripFormData } from "@/lib/trip-form";

const EMPTY = {
  destinationCity: "",
  destinationCountry: "",
  departureDate: "",
  returnDate: "",
  maxTravelers: "",
  gender: "",
  budgetEstimate: "",
  currency: "EUR",
  transport: "",
  theme: "",
  accommodationType: "",
  accommodationStars: "",
  accommodationRoomType: "",
  accommodationFacilities: [],
  accommodationLocation: "",
  accommodationLink: "",
} as unknown as TripFormInput;

/** The "Trip details" pop-up that creates a trip. */
export function CreateTripDialog({
  open,
  onClose,
  refreshOnCreate = true,
}: {
  open: boolean;
  onClose: () => void;
  refreshOnCreate?: boolean;
}) {
  const router = useRouter();
  const t = useTranslations("organizer.createTrip");

  async function onSubmit(values: TripInput, photo: File | null) {
    const result = await clientFetch<{ id: string }>("/api/trips", { form: toTripFormData(values, photo) });
    if (!result.ok) return result.error;
    trackInteraction("trip_created");
    toast.success(t("created"));
    if (refreshOnCreate) router.refresh();
    return null;
  }

  return (
    <TripFormDialog
      open={open}
      title={t("title")}
      description={t("description")}
      submitLabel={t("submit")}
      pendingLabel={t("pending")}
      initialValues={EMPTY}
      photoRequired
      discard={{
        title: t("title"),
        description: t("discardDescription"),
        keepLabel: t("keep"),
        discardLabel: t("discard"),
      }}
      onSubmit={onSubmit}
      onClose={onClose}
    />
  );
}

/** "Organize trip" button + the "Trip details" pop-up. */
export function CreateTripButton({
  defaultOpen = false,
  label,
  className,
  dashed = false,
}: {
  defaultOpen?: boolean;
  label?: string;
  className?: string;
  /** Renders the trigger as a dashed "+ label" card instead of the primary button. */
  dashed?: boolean;
}) {
  const router = useRouter();
  const t = useTranslations("organizer.dashboard");
  const [open, setOpen] = useState(defaultOpen);
  const text = label ?? t("createTrip");

  function close() {
    setOpen(false);
    router.replace("/organizer"); // back to the home page of the organizer, dropping ?new=1
  }

  return (
    <>
      {dashed ? (
        <button
          type="button"
          data-track="org-create-another"
          className={
            className ??
            "flex min-h-64 w-full flex-col items-center justify-center gap-3 rounded-[1.75rem] border-2 border-dashed bg-card/50 p-6 text-sm font-medium text-muted-foreground transition-colors hover:border-primary hover:text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          }
          onClick={() => setOpen(true)}
        >
          <span className="flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
            <Plus aria-hidden className="size-6" />
          </span>
          {text}
        </button>
      ) : (
        <Button size="lg" data-track="create-trip" className={className ?? "h-11 rounded-full px-6 text-base"} onClick={() => setOpen(true)}>
          {text} <Plus />
        </Button>
      )}

      <CreateTripDialog open={open} onClose={close} />
    </>
  );
}
