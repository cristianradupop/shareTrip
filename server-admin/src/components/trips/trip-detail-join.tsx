"use client";

import { useTranslations } from "next-intl";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { buttonVariants } from "@/components/ui/button";
import { JoinAction } from "@/components/trips/join-action";
import { FEED_RESTORE_KEY } from "@/lib/feed-restore";
import type { FeedTrip } from "server-app/shared";

// Leaving for the login page drops the feed snapshot, so a later Home visit does not jump to an old page.
function clearFeedSnapshot() {
  try {
    sessionStorage.removeItem(FEED_RESTORE_KEY);
  } catch {
    // storage unavailable: nothing to clear
  }
}

/** The Join action of the trip detail page, with a link to the member page once the viewer has joined. */
export function TripDetailJoin({ trip: initial }: { trip: FeedTrip }) {
  const t = useTranslations("trip");
  const router = useRouter();
  const [trip, setTrip] = useState(initial);

  return (
    <div className="flex flex-wrap items-center justify-end gap-3">
      {trip.viewerState === "joined" && (
        <Link href={`/joiner/trips/${trip.id}`} data-track="trip-member-page" className={buttonVariants({ variant: "outline", size: "lg" })}>
          {t("memberPage")}
        </Link>
      )}
      <div onClickCapture={trip.viewerState === undefined ? clearFeedSnapshot : undefined}>
        <JoinAction
          trip={trip}
          loginNext={`/trips/${trip.id}`}
          surface="light"
          onPatched={(patch) => {
            setTrip((prev) => ({ ...prev, ...patch }));
            router.refresh();
          }}
        />
      </div>
    </div>
  );
}
