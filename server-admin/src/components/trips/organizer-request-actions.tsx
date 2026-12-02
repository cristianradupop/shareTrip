"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { clientFetch } from "@/lib/client-api";

/** Approve / Decline buttons of one pending request on the organizer dashboard. */
export function OrganizerRequestActions({ tripId, userId }: { tripId: string; userId: string }) {
  const t = useTranslations("organizer.dashboard.requests");
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function decide(action: "approve" | "decline") {
    setBusy(true);
    const res = await clientFetch(`/api/organizer/trips/${tripId}/requests/${userId}`, { method: "PATCH", json: { action } });
    if (!res.ok) {
      setBusy(false);
      toast.error(res.error);
      return;
    }
    // Stay disabled: the refresh removes this row, and a second click would only hit "not pending".
    toast.success(t(action === "approve" ? "approved" : "declined"));
    router.refresh();
  }

  return (
    <div className="flex gap-2">
      <Button size="sm" disabled={busy} data-track="org-req-approve" onClick={() => void decide("approve")}>
        {t("approve")}
      </Button>
      <Button variant="outline" size="sm" disabled={busy} data-track="org-req-decline" onClick={() => void decide("decline")}>
        {t("decline")}
      </Button>
    </div>
  );
}
