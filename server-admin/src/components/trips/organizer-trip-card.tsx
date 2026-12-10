import { Bus, Car, Clock, Compass, MessageCircle, Plane, Ship, TrainFront, Users, Wallet, type LucideIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import Link from "next/link";
import { CancelTripButton } from "@/components/trips/cancel-trip-button";
import { EditTripButton } from "@/components/trips/edit-trip-button";
import { TripCover } from "@/components/trips/trip-cover";
import { TripRequestsDialog } from "@/components/trips/trip-requests-dialog";
import { buttonVariants } from "@/components/ui/button";
import { INTL_LOCALE, type Locale } from "@/i18n/config";
import { enumLabel } from "@/i18n/enum-label";
import { formatDateRange, formatMoney } from "@/lib/format";
import { countdown, seatPercent, seatsTaken, todayUtc, tripCardStatus, type TripCardStatus } from "@/lib/organizer-dashboard";
import { cn } from "@/lib/utils";
import { canEditTrip, type OrganizerTrip } from "server-app/shared";

const TRANSPORT_ICONS: Record<string, LucideIcon> = {
  plane: Plane,
  car: Car,
  bus: Bus,
  train: TrainFront,
  ship: Ship,
};

const PILL: Record<TripCardStatus, string> = {
  active: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
  full: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
  cancelled: "bg-muted text-muted-foreground",
  completed: "bg-muted text-muted-foreground",
};

export function OrganizerTripCard({ trip }: { trip: OrganizerTrip }) {
  const t = useTranslations("organizer.tripCard");
  const tEnums = useTranslations("enums");
  const intlLocale = INTL_LOCALE[useLocale() as Locale];
  const today = todayUtc();
  const status = tripCardStatus(trip, today);
  const left = status === "cancelled" ? null : countdown(trip.departureDate, today);
  const TransportIcon = TRANSPORT_ICONS[trip.transport] ?? Compass;
  const percent = seatPercent(seatsTaken(trip.joined), trip.maxTravelers);

  return (
    <article className="group flex flex-col overflow-hidden rounded-[1.75rem] bg-card p-2 ring-1 ring-border transition-shadow hover:shadow-xl hover:shadow-black/5">
      <div className="relative h-52 overflow-hidden rounded-[1.35rem]">
        <TripCover seed={trip.destinationCity} photoUrl={trip.photoUrl} className="transition-transform duration-700 group-hover:scale-105" />
        <span className={cn("absolute right-3 top-3 rounded-full px-3 py-1 text-xs font-semibold shadow-sm", PILL[status])}>{t(status)}</span>
        {left && (
          <span className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 rounded-full bg-black/60 px-3 py-1 text-xs font-medium text-white backdrop-blur">
            <Clock aria-hidden className="size-3.5" />
            {left.kind === "today" ? t("startsToday") : left.kind === "tomorrow" ? t("startsTomorrow") : t("startsIn", { days: left.days })}
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-1 px-3 pb-3 pt-4">
        <h3 className="text-lg font-semibold tracking-tight">
          {trip.destinationCity}, {trip.destinationCountry}
        </h3>
        <p className="text-sm text-muted-foreground">{formatDateRange(trip.departureDate, trip.returnDate, intlLocale)}</p>

        <div className="pt-2">
          <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <Users aria-hidden className="size-4 shrink-0" />
            <span>{t("seats", { taken: seatsTaken(trip.joined), max: trip.maxTravelers })}</span>
          </div>
          <div
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
            className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted"
          >
            <div className={cn("h-full rounded-full", status === "full" ? "bg-amber-500" : "bg-primary")} style={{ width: `${percent}%` }} />
          </div>
        </div>

        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-2 text-sm text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <Wallet aria-hidden className="size-4" /> {formatMoney(trip.budgetEstimate, trip.currency, intlLocale)}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <TransportIcon aria-hidden className="size-4" /> {enumLabel(tEnums, "transport", trip.transport)}
          </span>
        </p>

        <div className="mt-auto flex flex-wrap gap-2 pt-3">
          {canEditTrip(trip) && (
            <EditTripButton trip={trip} label={t("edit")} ariaLabel={t("editAria", { city: trip.destinationCity })} dataTrack="org-trip-edit" />
          )}
          <TripRequestsDialog trip={trip} label={t("requests")} />
          <Link
            href={`/organizer/messages?c=${trip.id}`}
            data-track="org-trip-chat"
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            <MessageCircle aria-hidden /> {t("chat")}
          </Link>
          {canEditTrip(trip) && <CancelTripButton tripId={trip.id} destination={`${trip.destinationCity}, ${trip.destinationCountry}`} />}
        </div>
      </div>
    </article>
  );
}
