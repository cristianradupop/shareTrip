import { ArrowRight, CalendarDays, Compass, Plane } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { JoinerRequestCard } from "@/components/joiner/joiner-request-card";
import { JoinerTripCard } from "@/components/joiner/joiner-trip-card";
import { QuickGuide } from "@/components/joiner/quick-guide";
import { FeedTripCard } from "@/components/trips/feed-trip-card";
import { apiGet } from "@/lib/api";
import { profileStrength } from "@/lib/joiner";
import type { JoinerOverviewResponse, JoinerRequestsPreview, JoinerTripsPreview, SuggestedTripsResponse, UnreadResponse } from "server-app/shared";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Joiner Dashboard" };

export default async function JoinerPage() {
  const user = await requireUser();
  const [{ overview }, upcomingPreview, requestsPreview, chat] = await Promise.all([
    apiGet<JoinerOverviewResponse>("/api/joiner/overview"),
    apiGet<JoinerTripsPreview>("/api/joiner/trips?list=trips&when=upcoming&limit=2"),
    apiGet<JoinerRequestsPreview>("/api/joiner/trips?list=requests&limit=3"),
    apiGet<UnreadResponse>("/api/conversations/unread").catch(() => ({ unreadTotal: 0, hasSent: false })),
  ]);
  const upcomingTrips = upcomingPreview.trips;
  const recentRequests = requestsPreview.requests;
  const { suggestedTrips } = upcomingTrips.length
    ? { suggestedTrips: [] }
    : await apiGet<SuggestedTripsResponse>("/api/joiner/trips?list=suggested&limit=3").catch(() => ({ suggestedTrips: [] }));

  const profileComplete = profileStrength(user).complete;
  const { pending, approved, declined } = overview.requests;
  const hasRequested = overview.trips > 0 || pending + approved + declined > 0;

  return (
    <div className="space-y-8">
      <section className="relative overflow-hidden rounded-[2rem] bg-white p-6 ring-1 ring-border sm:p-8 lg:p-10">
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-gradient-to-br from-primary/15 via-primary/5 to-transparent" />
        <p className="relative text-sm font-medium">Your traveler dashboard</p>
        <h1 className="relative mt-2 max-w-2xl text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">Ready for your next adventure, {user.firstName}?</h1>
        <p className="relative mt-3 max-w-xl text-sm leading-relaxed sm:text-base">Keep track of your trips, follow your requests, and discover a crew to travel with.</p>
        <Link href="/#trips" className="group relative mt-6 inline-flex h-12 items-center gap-3 rounded-full bg-primary py-1 pl-5 pr-1.5 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90">
          Explore trips <span className="flex size-9 items-center justify-center rounded-full bg-primary text-primary-foreground"><ArrowRight className="size-4" /></span>
        </Link>
      </section>

      <section aria-label="Joiner activity summary" className="grid gap-4 sm:grid-cols-3">
        <SummaryCard icon={<Plane className="size-5" />} value={overview.trips} label="Trips you're joining" href="/joiner/trips" tone="primary" />
        <SummaryCard icon={<CalendarDays className="size-5" />} value={overview.upcoming} label="Upcoming adventures" href="/joiner/trips" tone="primary" />
        <SummaryCard icon={<Compass className="size-5" />} value={overview.requests.pending} label="Requests awaiting a reply" href="/joiner/requests" tone="card" />
      </section>

      <QuickGuide profileComplete={profileComplete} hasRequested={hasRequested} hasChatted={chat.hasSent} />

      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div><p className="text-sm font-medium text-primary">On your calendar</p><h2 className="mt-1 text-2xl font-semibold tracking-tight text-foreground">Your next trips</h2></div>
          <Link href="/joiner/trips" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">All my trips <ArrowRight className="size-4" /></Link>
        </div>
        {upcomingTrips.length ? (
          <div className="grid gap-4 xl:grid-cols-2">{upcomingTrips.map((trip) => <JoinerTripCard key={trip.id} trip={trip} />)}</div>
        ) : (
          <div className="space-y-6">
            <div className="rounded-[1.5rem] border border-border bg-muted/40 p-7 text-center sm:p-9">
              <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary"><Compass className="size-6" /></span>
              <h3 className="mt-4 font-semibold text-foreground">Your next adventure is waiting</h3>
              <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">Browse community trips and send a request to join a group that fits your plans.</p>
              <Link href="/#trips" className="mt-4 inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90">Discover trips <ArrowRight className="size-4" /></Link>
            </div>

            {/* Suggested Trips Preview */}
            {suggestedTrips.length > 0 && (
              <div>
                <p className="mb-4 text-sm font-medium text-primary">Handpicked for you</p>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {suggestedTrips.map((trip) => (
                    <FeedTripCard key={trip.id} trip={trip} />
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      <section className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div><p className="text-sm font-medium text-primary">Stay in the loop</p><h2 className="mt-1 text-2xl font-semibold tracking-tight text-foreground">Recent requests</h2></div>
          <Link href="/joiner/requests" className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline">All requests <ArrowRight className="size-4" /></Link>
        </div>
        {recentRequests.length ? <div className="grid gap-3">{recentRequests.map((request) => <JoinerRequestCard key={request.tripId} request={request} />)}</div> : (
          <div className="rounded-[1.5rem] border border-border bg-muted/40 p-6 text-center">
            <p className="font-medium text-foreground">No requests yet</p><p className="mt-1 text-sm text-muted-foreground">When you ask to join a trip, its progress will show here.</p>
          </div>
        )}
      </section>
    </div>
  );
}

function SummaryCard({ icon, value, label, href, tone }: { icon: React.ReactNode; value: number; label: string; href: string; tone: "primary" | "card" }) {
  const styles = {
    primary: "bg-primary text-primary-foreground",
    card: "bg-card text-card-foreground ring-1 ring-border",
  };
  return (
    <Link href={href} className={`flex min-h-36 flex-col justify-between rounded-[1.5rem] p-5 transition-transform hover:-translate-y-0.5 ${styles[tone]}`}>
      <span className={`flex size-10 items-center justify-center rounded-full ${tone === "card" ? "bg-muted text-foreground" : "bg-white/12"}`}>{icon}</span>
      <span><span className="block text-3xl font-semibold leading-none">{value}</span><span className={`mt-2 block text-sm ${tone === "card" ? "text-muted-foreground" : "opacity-80"}`}>{label}</span></span>
    </Link>
  );
}

