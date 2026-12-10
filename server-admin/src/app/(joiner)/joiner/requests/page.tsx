import { BellRing, Compass } from "lucide-react";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { JoinerRequestCard } from "@/components/joiner/joiner-request-card";
import { UrlPagination } from "@/components/list-pagination";
import { OrganizerRequestActions } from "@/components/trips/organizer-request-actions";
import { UserAvatar } from "@/components/user-menu";
import { VerifiedBadge } from "@/components/verified-badge";
import { apiGet } from "@/lib/api";
import type { JoinerOverviewResponse, JoinerRequestsPage, OrganizerPendingRequest } from "server-app/shared";
import { requireUser } from "@/lib/session";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("joiner.meta"))("requests") };
}

export default async function JoinerRequestsPage({ searchParams }: PageProps<"/joiner/requests">) {
  await requireUser();
  const t = await getTranslations("joiner.requests");
  const sp = await searchParams;
  // Paging is parsed and clamped by server-app; the page only forwards it.
  const query = new URLSearchParams({ list: "requests" });
  if (typeof sp.page === "string") query.set("page", sp.page);
  if (typeof sp.size === "string") query.set("size", sp.size);
  const [{ requests, ...meta }, { overview }, { requests: incoming }] = await Promise.all([
    apiGet<JoinerRequestsPage>(`/api/joiner/trips?${query}`),
    apiGet<JoinerOverviewResponse>("/api/joiner/overview"),
    // Requests other people sent to the trips this user organizes (newest first, capped by the API at 10).
    apiGet<{ requests: OrganizerPendingRequest[] }>("/api/organizer/requests?limit=10"),
  ]);
  const pending = overview.requests.pending;

  return (
    <div className="space-y-6">
      <header>
        <p className="text-sm font-medium text-primary">{t("eyebrow")}</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight sm:text-4xl">{t("title")}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{t("lead")}</p>
      </header>
      {incoming.length > 0 && (
        <section id="incoming-requests" className="rounded-[1.75rem] bg-card p-5 ring-1 ring-border">
          <h2 className="text-lg font-semibold">{t("incomingTitle")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{t("incomingLead")}</p>
          <ul className="mt-4 grid gap-4 sm:grid-cols-2">
            {incoming.map((r) => (
              <li key={`${r.tripId}:${r.userId}`} className="space-y-2 rounded-2xl bg-muted/40 p-3">
                <div className="flex items-center gap-3">
                  <UserAvatar name={r.name} image={r.image} className="size-10" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{r.name}</p>
                    <p className="truncate text-xs text-muted-foreground">{r.tripCity}, {r.tripCountry}</p>
                    <VerifiedBadge verified={r.verified} />
                  </div>
                </div>
                <OrganizerRequestActions tripId={r.tripId} userId={r.userId} />
              </li>
            ))}
          </ul>
          <Link href="/organizer/trips" data-track="joiner-requests-incoming-all" className="mt-4 inline-flex text-sm font-medium text-primary hover:underline">{t("incomingAll")}</Link>
        </section>
      )}
      {requests.length ? (
        <>
          <div className="flex items-center gap-3 rounded-[1.25rem] bg-primary/8 p-4 text-sm ring-1 ring-primary/15">
            <BellRing className="size-5 shrink-0 text-primary" />
            <p>{pending ? <><span className="font-semibold">{t("pending", { count: pending })}</span> {t("pendingHint")}</> : t("caughtUp")}</p>
          </div>
          <div id="joiner-requests-list" className="grid gap-3">{requests.map((request) => <JoinerRequestCard key={request.tripId} request={request} />)}</div>
          <UrlPagination meta={meta} listId="joiner-requests-list" />
        </>
      ) : (
        <div className="rounded-[1.75rem] border border-dashed bg-muted/40 px-6 py-12 text-center sm:px-10">
          <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-primary/10 text-primary"><Compass className="size-7" /></span>
          <h2 className="mt-4 text-xl font-semibold">{t("emptyTitle")}</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{t("emptyBody")}</p>
          <Link href="/#trips" data-track="joiner-requests-discover" className="mt-5 inline-flex rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90">{t("discover")}</Link>
        </div>
      )}
    </div>
  );
}
