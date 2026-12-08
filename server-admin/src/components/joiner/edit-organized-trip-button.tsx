"use client";

import { Loader2, Pencil } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import type { OrganizerTrip, PublicTripResponse } from "server-app/shared";
import { EditTripDialog } from "@/components/trips/edit-trip-button";
import { clientFetch } from "@/lib/client-api";
import { feedTripToOrganizerTrip } from "@/lib/trip-form";

/**
 * "Edit" on a My Trips card the user organizes. The joiner list carries no form fields, so the trip is
 * loaded on click (`GET /api/trips/[id]`) and then the organizer zone's edit dialog opens.
 */
export function EditOrganizedTripButton({ tripId, city }: { tripId: string; city: string }) {
  const t = useTranslations("joiner.card");
  const [trip, setTrip] = useState<OrganizerTrip | null>(null);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);

  async function onClick() {
    setLoading(true);
    const result = await clientFetch<PublicTripResponse>(`/api/trips/${tripId}`);
    setLoading(false);
    if (!result.ok || !result.isOwner) {
      toast.error(t("editError"));
      return;
    }
    setTrip(feedTripToOrganizerTrip(result.trip));
    setOpen(true);
  }

  return (
    <>
      <button
        type="button"
        onClick={onClick}
        disabled={loading}
        aria-label={t("editAria", { city })}
        data-track="joiner-trip-edit"
        className="inline-flex h-11 items-center justify-center gap-2 rounded-full border border-border bg-background px-6 text-sm font-medium transition-colors hover:bg-muted disabled:opacity-60"
      >
        {loading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Pencil className="size-4" aria-hidden />}
        {t("edit")}
      </button>
      {trip && <EditTripDialog trip={trip} open={open} onClose={() => setOpen(false)} />}
    </>
  );
}
