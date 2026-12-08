"use client";

import { Pencil } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { TripFormDialog } from "@/components/trips/trip-form-dialog";
import { Button } from "@/components/ui/button";
import type { OrganizerTrip, TripInput } from "server-app/shared";
import { trackInteraction } from "@/lib/analytics";
import { clientFetch } from "@/lib/client-api";
import { toTripFormData, toTripFormValues } from "@/lib/trip-form";

/** "Edit" button + the pre-filled "Edit trip" pop-up. */
export function EditTripButton({
  trip,
  label = "Edit",
  ariaLabel,
  dataTrack,
}: {
  trip: OrganizerTrip;
  label?: string;
  ariaLabel?: string;
  dataTrack?: string;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        aria-label={ariaLabel ?? `Edit trip to ${trip.destinationCity}`}
        data-track={dataTrack}
        onClick={() => setOpen(true)}
      >
        <Pencil /> {label}
      </Button>

      <EditTripDialog trip={trip} open={open} onClose={() => setOpen(false)} />
    </>
  );
}

/** The pre-filled "Edit trip" pop-up; saves through `PATCH /api/trips/[id]`, which checks ownership. */
export function EditTripDialog({ trip, open, onClose }: { trip: OrganizerTrip; open: boolean; onClose: () => void }) {
  const router = useRouter();

  async function onSubmit(values: TripInput, photo: File | null) {
    const result = await clientFetch(`/api/trips/${trip.id}`, { method: "PATCH", form: toTripFormData(values, photo) });
    if (!result.ok) return result.error;
    trackInteraction("trip_edited");
    toast.success("Trip updated");
    router.refresh();
    return null;
  }

  return (
    <TripFormDialog
      open={open}
      title="Edit trip"
      description="Update the trip details below. All fields are required."
      submitLabel="Save"
      pendingLabel="Saving…"
      initialValues={toTripFormValues(trip)}
      currentPhotoUrl={trip.photoUrl}
      requireChanges
      discard={{
        title: "Discard changes?",
        description: "Your changes to this trip will be lost.",
        keepLabel: "Keep editing",
        discardLabel: "Discard",
      }}
      onSubmit={onSubmit}
      onClose={onClose}
    />
  );
}
