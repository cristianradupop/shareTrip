import { Star } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { cache } from "react";
import { UrlPagination } from "@/components/list-pagination";
import { MainNav } from "@/components/main-nav";
import { NewOrganizerHero } from "@/components/ratings/new-organizer-hero";
import { OrganizerRatingBadge } from "@/components/ratings/organizer-rating-badge";
import { UserAvatar } from "@/components/user-menu";
import { VerifiedBadge } from "@/components/verified-badge";
import { apiFetch } from "@/lib/api";
import { INTL_LOCALE, type Locale } from "@/i18n/config";
import { formatDay } from "@/lib/format";
import { getSession } from "@/lib/session";
import type { OrganizerPageResponse } from "server-app/shared";

// Shared by generateMetadata and the page, so one request serves both.
const loadOrganizer = cache(async (id: string, page: string, size: string): Promise<OrganizerPageResponse> => {
  // Paging is parsed and clamped by server-app; the page only forwards it.
  const query = new URLSearchParams();
  if (page) query.set("page", page);
  if (size) query.set("size", size);
  const res = await apiFetch(`/api/organizers/${encodeURIComponent(id)}?${query}`);
  if (res.status === 404) notFound();
  if (!res.ok) throw new Error(`server-app /api/organizers/:id answered ${res.status}`);
  return (await res.json()) as OrganizerPageResponse;
});

export async function generateMetadata({ params, searchParams }: PageProps<"/organizers/[id]">): Promise<Metadata> {
  const { id } = await params;
  const sp = await searchParams;
  const { organizer } = await loadOrganizer(id, typeof sp.page === "string" ? sp.page : "", typeof sp.size === "string" ? sp.size : "");
  return { title: (await getTranslations("organizer"))("metaTitle", { name: organizer.name }) };
}

export default async function OrganizerPage({ params, searchParams }: PageProps<"/organizers/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const { organizer, reviews, ...meta } = await loadOrganizer(
    id,
    typeof sp.page === "string" ? sp.page : "",
    typeof sp.size === "string" ? sp.size : "",
  );
  const session = await getSession();
  const [t, tRating, locale] = await Promise.all([getTranslations("organizer"), getTranslations("rating"), getLocale()]);
  const intl = INTL_LOCALE[locale as Locale];
  const isSelf = session?.user.id === organizer.id;

  if (!organizer.hasOrganized) {
    return (
      <main className="mx-auto w-full max-w-[1920px] space-y-3 px-3 py-3 sm:space-y-4 sm:px-4 sm:py-4">
        <NewOrganizerHero name={organizer.name} image={organizer.image} isSelf={isSelf}>
          <MainNav />
        </NewOrganizerHero>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-[1920px] space-y-3 px-3 py-3 sm:space-y-4 sm:px-4 sm:py-4">
      <section className="relative isolate overflow-hidden rounded-[2rem] bg-ink text-ink-foreground">
        <MainNav />
        <div className="flex items-center gap-4 px-5 pb-10 pt-16 sm:px-10">
          <UserAvatar name={organizer.name} image={organizer.image} className="size-16" />
          <div className="min-w-0">
            <h1 className="flex flex-wrap items-center gap-x-3 gap-y-1 text-3xl font-semibold tracking-tight sm:text-5xl">
              <span className="min-w-0 break-words">{organizer.name}</span>
              <VerifiedBadge verified={organizer.verified} />
            </h1>
            <OrganizerRatingBadge
              {...organizer.rating}
              size="md"
              // The header sits on bg-ink in both themes: the default muted/amber-600 colours are too dark here.
              className={organizer.rating.count === 0 ? "mt-2 text-ink-foreground/80" : "mt-2 text-amber-400"}
            />
          </div>
        </div>
      </section>

      <section className="rounded-[2rem] bg-card p-5 text-card-foreground sm:p-8 lg:p-10">
        <h2 className="text-sm font-medium text-primary">{t("reviews")}</h2>
        {reviews.length ? (
          <>
            <ul id="organizer-reviews" className="mt-4 grid gap-3">
              {reviews.map((r) => (
                <li key={r.id} className="rounded-[1.5rem] bg-muted p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <p className="font-medium">{r.reviewerName}</p>
                    <p className="text-muted-foreground">{formatDay(r.createdAt, intl)}</p>
                  </div>
                  <p
                    role="img"
                    aria-label={tRating("outOfFive", { stars: r.stars })}
                    className="mt-2 flex items-center gap-0.5 text-amber-500"
                  >
                    {[1, 2, 3, 4, 5].map((n) => (
                      <Star key={n} aria-hidden className={n <= r.stars ? "size-4 fill-current" : "size-4 text-muted-foreground/40"} />
                    ))}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {r.destinationCity}, {r.destinationCountry}
                  </p>
                  {r.comment && <p className="mt-3 whitespace-pre-line break-words">{r.comment}</p>}
                </li>
              ))}
            </ul>
            <div className="mt-6">
              <UrlPagination meta={meta} listId="organizer-reviews" />
            </div>
          </>
        ) : (
          <p className="mt-4 text-muted-foreground">{t("noReviews")}</p>
        )}
      </section>
    </main>
  );
}
