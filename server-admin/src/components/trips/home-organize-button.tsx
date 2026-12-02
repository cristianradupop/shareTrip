"use client";

import { useSearchParams } from "next/navigation";
import { useRef } from "react";
import { ArrowBadge } from "@/components/arrow-badge";
import { CreateTripDialog } from "@/components/trips/create-trip-dialog";
import { homeNewTripUrl, isNewTripOpen } from "@/lib/new-trip-url";

/** Hero "Organize a trip" button: opens the create form over Home, kept in step with `?new=1`. */
export function HomeOrganizeButton({ label }: { label: string }) {
  const searchParams = useSearchParams();
  const pushedRef = useRef(false);

  function open() {
    pushedRef.current = true;
    window.history.pushState(null, "", homeNewTripUrl(window.location.search, true));
  }

  function close() {
    // A second close before popstate lands would otherwise stack an extra "/" entry.
    if (!isNewTripOpen(new URLSearchParams(window.location.search))) return;
    if (pushedRef.current) {
      pushedRef.current = false;
      window.history.back();
    } else {
      window.history.replaceState(null, "", homeNewTripUrl(window.location.search, false));
    }
  }

  return (
    <>
      <button
        type="button"
        data-track="home-organize"
        onClick={open}
        className="group inline-flex h-12 items-center gap-3 rounded-full bg-white py-1 pl-6 pr-1.5 text-sm font-semibold text-ink transition-colors hover:bg-white/90"
      >
        {label} <ArrowBadge direction="right" className="size-9" />
      </button>
      <CreateTripDialog open={isNewTripOpen(searchParams)} onClose={close} refreshOnCreate={false} />
    </>
  );
}
