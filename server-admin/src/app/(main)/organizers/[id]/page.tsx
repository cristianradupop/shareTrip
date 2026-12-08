import { Star } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { cache } from "react";
import { UrlPagination } from "@/components/list-pagination";
import { MainNav } from "@/components/main-nav";
import { OrganizerRatingBadge } from "@/components/ratings/organizer-rating-badge";
import { UserAvatar } from "@/components/user-menu";
import { VerifiedBadge } from "@/components/verified-badge";
import { apiFetch } from "@/lib/api";
import { INTL_LOCALE, type Locale } from "@/i18n/config";
import { formatDay, formatMonthYear } from "@/lib/format";
import { newOrganizerCopy } from "@/lib/rating";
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
  const [t, tRating, tStyle, locale] = await Promise.all([
    getTranslations("organizer"),
    getTranslations("rating"),
    getTranslations("enums.travelStyle"),
    getLocale(),
  ]);
  const intl = INTL_LOCALE[locale as Locale];
  const isSelf = session?.user.id === organizer.id;
  const firstName = organizer.name.split(" ")[0];
  const { variant, ctaHref } = newOrganizerCopy(firstName, isSelf);
  const stats = [
    { label: t("statsOrganized"), value: String(organizer.stats.tripsOrganized) },
    { label: t("statsJoined"), value: String(organizer.stats.tripsJoined) },
    { label: t("memberSince"), value: formatMonthYear(organizer.stats.memberSince, intl) },
  ];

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

      <section className="space-y-6 rounded-[2rem] bg-card p-5 text-card-foreground sm:p-8 lg:p-10">
        <dl className="grid gap-3 sm:grid-cols-3">
          {stats.map((stat) => (
            <div key={stat.label} className="rounded-[1.5rem] bg-muted p-5">
              <dt className="text-sm text-muted-foreground">{stat.label}</dt>
              <dd className="mt-1 text-2xl font-semibold tracking-tight">{stat.value}</dd>
            </div>
          ))}
        </dl>
        <div>
          <h2 className="text-sm font-medium text-primary">{t("aboutMe")}</h2>
          {organizer.bio ? (
            <p className="mt-2 whitespace-pre-line break-words">{organizer.bio}</p>
          ) : (
            <p className="mt-2 text-muted-foreground">{t("noBio")}</p>
          )}
        </div>
        <div>
          <h2 className="text-sm font-medium text-primary">{t("travelStyles")}</h2>
          {organizer.travelStyles.length ? (
            <ul className="mt-2 flex flex-wrap gap-2">
              {organizer.travelStyles.map((style) => (
                <li key={style} className="rounded-full border px-3.5 py-1.5 text-sm">
                  {tStyle(style)}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-muted-foreground">{t("noStyles")}</p>
          )}
        </div>
      </section>

      <section className="rounded-[2rem] bg-card p-5 text-card-foreground sm:p-8 lg:p-10">
        {!organizer.hasOrganized ? (
          <>
            <h2 className="text-sm font-medium text-primary">{t("newOrganizer")}</h2>
            <p className="mt-2 max-w-2xl text-balance text-xl font-semibold tracking-tight sm:text-2xl">
              {variant === "self" ? t("heroSelf") : t("heroVisitor", { name: firstName })}
            </p>
            <Link
              href={ctaHref}
              data-track="organizer-new-cta"
              className="mt-4 inline-block text-sm font-medium text-primary hover:underline"
            >
              {variant === "self" ? t("ctaSelf") : t("ctaVisitor")}
            </Link>
          </>
        ) : (
          <>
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
          </>
        )}
      </section>
    </main>
  );
}
