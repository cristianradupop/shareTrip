import { Briefcase, CalendarClock, Inbox, MapPin, Star, Users } from "lucide-react";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";
import type { ReactNode } from "react";
import { OrganizerRatingBadge } from "@/components/ratings/organizer-rating-badge";
import { CopyInviteButton } from "@/components/trips/copy-invite-button";
import { CreateTripButton } from "@/components/trips/create-trip-dialog";
import { EditTripButton } from "@/components/trips/edit-trip-button";
import { OrganizerRequestActions } from "@/components/trips/organizer-request-actions";
import { OrganizerTripCard } from "@/components/trips/organizer-trip-card";
import { TripCover } from "@/components/trips/trip-cover";
import { buttonVariants } from "@/components/ui/button";
import { UserAvatar } from "@/components/user-menu";
import { VerifiedBadge } from "@/components/verified-badge";
import { INTL_LOCALE, type Locale } from "@/i18n/config";
import { apiGet } from "@/lib/api";
import { formatDateRange } from "@/lib/format";
import { countdown, todayUtc, type Countdown } from "@/lib/organizer-dashboard";
import { requireUser } from "@/lib/session";
import { cn } from "@/lib/utils";
import { canEditTrip, type OrganizerPageResponse, type OrganizerPendingRequest, type OrganizerStatsResponse, type OrganizerTrip } from "server-app/shared";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("organizer.dashboard"))("pageTitle") };
}

export default async function OrganizerDashboard({ searchParams }: PageProps<"/organizer">) {
  const user = await requireUser();
  const { new: openNew } = await searchParams;
  const t = await getTranslations("organizer.dashboard");
  const tCard = await getTranslations("organizer.tripCard");
  const intlLocale = INTL_LOCALE[(await getLocale()) as Locale];
  const [{ stats, nextTrip }, { trips }, { requests }, rating] = await Promise.all([
    apiGet<OrganizerStatsResponse>("/api/organizer/stats"),
    apiGet<{ trips: OrganizerTrip[] }>("/api/organizer/trips?limit=6"),
    apiGet<{ requests: OrganizerPendingRequest[] }>("/api/organizer/requests?limit=3"),
    apiGet<OrganizerPageResponse>(`/api/organizers/${user.id}?size=1`).then(
      (r) => r.organizer.rating,
      () => ({ averageRating: null, count: 0 }),
    ),
  ]);

  const today = todayUtc();
  const next = nextTrip; // the nearest upcoming trip across all of the organizer's trips (server-side)
  const nextLeft = next ? countdown(next.departureDate, today) : null;

  function countdownText(c: Countdown): string {
    return c.kind === "today" ? tCard("startsToday") : c.kind === "tomorrow" ? tCard("startsTomorrow") : tCard("startsIn", { days: c.days });
  }

  const subtitle = !nextLeft
    ? t("subtitleNone")
    : nextLeft.kind === "today"
      ? t("subtitleToday")
      : nextLeft.kind === "tomorrow"
        ? t("subtitleTomorrow")
        : t("subtitleDays", { days: nextLeft.days });

  return (
    <div className="space-y-8">
      <header className="relative isolate overflow-hidden rounded-[2rem] bg-card p-6 shadow-sm ring-1 ring-border sm:p-8 lg:p-10">
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 bg-gradient-to-br from-primary/15 via-primary/5 to-transparent" />
        {/* Phones: the same photo, softly behind the text. */}
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-20 opacity-25 md:hidden">
          <TripCover seed={next?.destinationCity ?? "TripTogether"} photoUrl={next?.photoUrl} sizes="100vw" />
        </div>
        {/* The next trip's own cover (or a travel photo), faded into the card so the text side stays readable. */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-y-0 right-0 -z-10 hidden w-[60%] [mask-image:linear-gradient(to_right,transparent,black_55%)] md:block"
        >
          <TripCover seed={next?.destinationCity ?? "TripTogether"} photoUrl={next?.photoUrl} sizes="(max-width: 1280px) 60vw, 760px" />
        </div>
        <div className="relative flex min-h-36 flex-col justify-center gap-5 sm:min-h-44">
          <div className="max-w-xl">
            <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{t("welcome", { name: user.firstName })}</h1>
            <p className="mt-2 text-muted-foreground sm:text-lg">{subtitle}</p>
          </div>
          <div>
            <CreateTripButton defaultOpen={openNew === "1"} label={t("createTrip")} />
          </div>
        </div>
        {next && (
          <p className="absolute bottom-4 right-4 hidden items-center gap-1.5 rounded-full bg-black/45 px-3 py-1.5 text-xs font-medium text-white backdrop-blur md:inline-flex">
            <MapPin className="size-3.5" aria-hidden />
            {next.destinationCity}, {next.destinationCountry} · {formatDateRange(next.departureDate, next.returnDate, intlLocale)}
          </p>
        )}
      </header>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard icon={<Briefcase className="size-5" />} value={stats.activeTrips} label={t("kpi.activeTrips")} sub={t("kpi.openForJoiners", { count: stats.openTrips })} />
        <KpiCard
          icon={<Users className="size-5" />}
          value={stats.seatsTaken}
          label={t("kpi.travelers")}
          sub={t("kpi.seatsFilled", { taken: stats.seatsTaken, total: stats.seatsTotal })}
        />
        <KpiCard
          icon={<Inbox className="size-5" />}
          value={stats.pendingRequests}
          label={t("kpi.pending")}
          sub={stats.pendingRequests > 0 ? t("kpi.pendingReview") : t("kpi.pendingNone")}
          highlight={stats.pendingRequests > 0}
          href="#requests"
          dataTrack="org-kpi-pending"
        />
        <div className="flex items-center gap-4 rounded-[1.75rem] bg-card p-5 ring-1 ring-border">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400">
            <Star className="size-5" aria-hidden />
          </span>
          <div className="min-w-0 space-y-2">
            <p className="text-sm font-medium">{t("kpi.rating")}</p>
            <OrganizerRatingBadge {...rating} size="md" />
          </div>
        </div>
      </section>

      <div className="grid gap-8 xl:grid-cols-12">
        <section className="min-w-0 xl:col-span-8">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-xl font-semibold">{t("trips.title")}</h2>
            {trips.length > 0 && (
              <Link href="/organizer/trips" data-track="org-view-all" className="text-sm font-medium text-primary hover:underline">
                {t("trips.viewAll")}
              </Link>
            )}
          </div>

          {trips.length === 0 ? (
            <div className="rounded-[1.75rem] border border-dashed bg-card p-10 text-center">
              <p className="font-medium">{t("trips.emptyTitle")}</p>
              <p className="mt-1 text-sm text-muted-foreground">{t("trips.emptyBody")}</p>
              <div className="mt-5 flex justify-center">
                <CreateTripButton label={t("trips.createFirst")} />
              </div>
            </div>
          ) : (
            <div className="grid gap-5 sm:grid-cols-2">
              {trips.map((trip) => (
                <OrganizerTripCard key={trip.id} trip={trip} />
              ))}
              <CreateTripButton dashed label={t("trips.createAnother")} />
            </div>
          )}
        </section>

        <aside className="grid min-w-0 content-start gap-6 md:grid-cols-2 xl:col-span-4 xl:grid-cols-1">
          <section id="requests" className="scroll-mt-24 rounded-[1.75rem] bg-card p-5 ring-1 ring-border">
            <h2 className="text-lg font-semibold">{t("requests.title")}</h2>
            {requests.length === 0 ? (
              <div className="mt-3 space-y-4">
                <p className="text-sm text-muted-foreground">{t("requests.empty")}</p>
                {next && <CopyInviteButton tripId={next.id} />}
              </div>
            ) : (
              <ul className="mt-4 space-y-4">
                {requests.map((r) => (
                  <li key={`${r.tripId}:${r.userId}`} className="space-y-2">
                    <div className="flex items-center gap-3">
                      <UserAvatar name={r.name} image={r.image} className="size-10" />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{r.name}</p>
                        <p className="truncate text-xs text-muted-foreground">{r.tripCity}</p>
                        <VerifiedBadge verified={r.verified} />
                      </div>
                    </div>
                    <OrganizerRequestActions tripId={r.tripId} userId={r.userId} />
                  </li>
                ))}
              </ul>
            )}
          </section>

          {next && (
            <section className="rounded-[1.75rem] bg-card p-5 ring-1 ring-border">
              <h2 className="flex items-center gap-2 text-lg font-semibold">
                <CalendarClock aria-hidden className="size-5 text-primary" /> {t("next.title")}
              </h2>
              <p className="mt-3 font-medium">
                {next.destinationCity}, {next.destinationCountry}
              </p>
              <p className="text-sm text-muted-foreground">{formatDateRange(next.departureDate, next.returnDate, intlLocale)}</p>
              {nextLeft && <p className="mt-1 text-sm font-medium text-primary">{countdownText(nextLeft)}</p>}
              <div className="mt-4 flex flex-wrap gap-2">
                <Link
                  href={`/organizer/messages?c=${next.id}`}
                  data-track="org-next-chat"
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                >
                  {t("next.chat")}
                </Link>
                {canEditTrip(next) ? (
                  <EditTripButton trip={next} label={t("next.edit")} ariaLabel={`${t("next.edit")}: ${next.destinationCity}`} dataTrack="org-next-edit" />
                ) : (
                  <Link href={`/trips/${next.id}`} data-track="org-next-view" className={buttonVariants({ variant: "outline", size: "sm" })}>
                    {t("next.view")}
                  </Link>
                )}
              </div>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}

function KpiCard({
  icon,
  value,
  label,
  sub,
  highlight = false,
  href,
  dataTrack,
}: {
  icon: ReactNode;
  value: number;
  label: string;
  sub: string;
  highlight?: boolean;
  href?: string;
  dataTrack?: string;
}) {
  const classes = cn(
    "flex items-center gap-4 rounded-[1.75rem] p-5 ring-1",
    highlight ? "bg-amber-50 ring-amber-300 dark:bg-amber-950/40 dark:ring-amber-800" : "bg-card ring-border",
    href && "transition-shadow hover:shadow-lg hover:shadow-black/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
  );
  const body = (
    <>
      <div
        className={cn(
          "flex size-11 shrink-0 items-center justify-center rounded-full",
          highlight ? "bg-amber-200 text-amber-800 dark:bg-amber-900 dark:text-amber-200" : "bg-primary/10 text-primary",
        )}
      >
        {icon}
      </div>
      <div className="min-w-0">
        <p className="text-3xl font-semibold leading-none tracking-tight">{value}</p>
        <p className="mt-1.5 text-sm font-medium">{label}</p>
        <p className="text-xs text-muted-foreground">{sub}</p>
      </div>
    </>
  );
  return href ? (
    <a href={href} data-track={dataTrack} className={classes}>
      {body}
    </a>
  ) : (
    <div className={classes}>{body}</div>
  );
}
