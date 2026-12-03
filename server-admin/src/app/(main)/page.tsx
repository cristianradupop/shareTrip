import { BadgeCheck, ChevronDown, CircleQuestionMark, Mail, MapPinned, MessagesSquare, Phone, ShieldCheck, Ticket, UserCheck, Users, Wallet } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { getTranslations } from "next-intl/server";
import { ArrowBadge } from "@/components/arrow-badge";
import { ContactForm } from "@/components/contact/contact-form";
import { CopyEmailButton } from "@/components/contact/copy-email-button";
import { SocialLinks } from "@/components/contact/social-links";
import { MainNav } from "@/components/main-nav";
import { FeedClient } from "@/components/trips/feed-client";
import { HomeOrganizeButton } from "@/components/trips/home-organize-button";
import { FeedCounter, FeedCounterProvider } from "@/components/trips/feed-counter";
import { apiGet } from "@/lib/api";
import { CONTACT_EMAIL, CONTACT_PHONE, CONTACT_PHONE_HREF } from "@/lib/contact-info";
import { hasFilters, parseFilters, type FeedPlace } from "@/lib/feed-filters";
import { feedQuery } from "@/lib/feed-state";
import { JOIN_TRIP_LOGIN_HREF, NEW_TRIP_LOGIN_HREF } from "@/lib/new-trip-url";
import { getSession } from "@/lib/session";
import type { FeedTrip } from "server-app/shared";
import { cn } from "@/lib/utils";
import bridgePhoto from "../../../public/photos/bridge.jpg";
import alpsPhoto from "../../../public/photos/alps-clouds.jpg";
import boatLakePhoto from "../../../public/photos/boat-lake.jpg";
import crewPhoto from "../../../public/photos/crew.jpg";
import forestPeaksPhoto from "../../../public/photos/forest-peaks.jpg";
import heroPhoto from "../../../public/photos/hero.jpg";
import roadtripPhoto from "../../../public/photos/roadtrip.jpg";
import tentPhoto from "../../../public/photos/tent.jpg";
import desertRoadPhoto from "../../../public/photos/desert-road.jpg";

// The quote text and the photo alt come from the messages (home.quotes.<key>); the authors' names stay as they are.
const QUOTES = [
  { key: "augustine", author: "Saint Augustine", photo: boatLakePhoto },
  { key: "hillary", author: "Sir Edmund Hillary", photo: alpsPhoto },
  { key: "tolkien", author: "J.R.R. Tolkien", photo: tentPhoto },
] as const;

const WHY = [
  { key: "verified", Icon: ShieldCheck, tint: "bg-blue-500/12 text-blue-600 dark:text-blue-300" },
  { key: "budget", Icon: Wallet, tint: "bg-emerald-500/12 text-emerald-600 dark:text-emerald-300" },
  { key: "messaging", Icon: MessagesSquare, tint: "bg-violet-500/12 text-violet-600 dark:text-violet-300" },
  { key: "control", Icon: UserCheck, tint: "bg-amber-500/12 text-amber-600 dark:text-amber-300" },
] as const;

const ABOUT_STATS = [
  { key: "aboutStatVerify", Icon: BadgeCheck },
  { key: "aboutStatGroup", Icon: Users },
  { key: "aboutStatFees", Icon: Ticket },
] as const;

const FAQ = ["join", "booking", "verify", "ratings"] as const;


export default async function HomePage({ searchParams }: PageProps<"/">) {
  const query = await searchParams;
  const { forbidden } = query;
  const filters = parseFilters(query);
  const [t, session] = await Promise.all([getTranslations("home"), getSession()]);
  type FeedResponse = { trips: FeedTrip[]; nextCursor: string | null; now: string; total?: number };
  let feed: FeedResponse | null = null;
  let cities: string[] = [];
  let places: FeedPlace[] = [];
  // The landing must render even when the feed is down; the island shows an error with Retry.
  const [pageResult, citiesResult] = await Promise.allSettled([
    apiGet<FeedResponse>(`/api/feed${hasFilters(filters) ? `?${feedQuery(filters)}` : ""}`),
    apiGet<{ cities: string[]; places?: FeedPlace[] }>("/api/feed/cities"),
  ]);
  if (pageResult.status === "fulfilled") feed = pageResult.value;
  if (citiesResult.status === "fulfilled") {
    cities = citiesResult.value.cities;
    places = citiesResult.value.places ?? [];
  }

  return (
    <main className="mx-auto w-full max-w-[1920px] space-y-3 px-3 pt-3 sm:space-y-4 sm:px-4 sm:pt-4">
      {/* HERO: one big rounded photo card, headline bottom-left, call to action bottom-right. */}
      <section
        id="home"
        className="relative isolate flex min-h-[min(94svh,820px)] scroll-mt-4 flex-col overflow-hidden rounded-[2rem] bg-ink text-white"
      >
        <Image
          src={heroPhoto}
          alt={t("heroAlt")}
          fill
          priority
          placeholder="blur"
          sizes="(max-width: 1920px) 100vw, 1920px"
          className="-z-20 object-cover object-[60%_50%]"
        />
        <div
          aria-hidden
          className="absolute inset-0 -z-10 bg-gradient-to-t from-black/80 via-black/20 to-black/45"
        />
        <MainNav />

        <div className="mt-auto grid gap-10 px-5 pb-8 pt-24 sm:px-10 sm:pb-12 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:items-end">
          <div>
            {forbidden && (
              <p className="mb-6 inline-block rounded-full bg-primary px-4 py-2 text-sm font-medium">
                {t("forbidden")}
              </p>
            )}
            <p className="mb-5 flex flex-wrap gap-x-8 gap-y-1 text-sm text-white/75">
              <span>{t("tagCommunity")}</span>
              <span>{t("tagSmallGroups")}</span>
              <span>{t("tagOrganizeOrJoin")}</span>
            </p>
            <h1 className="max-w-[14ch] break-words text-5xl font-semibold leading-[1.02] tracking-tight sm:text-6xl lg:text-7xl">
              {t("heading")}
            </h1>
          </div>

          <div className="max-w-md lg:justify-self-end">
            <h2 className="text-2xl font-semibold tracking-tight">{t("heroTitle")}</h2>
            <p className="mt-3 text-white/80">{t("heroBody")}</p>
            <div className="mt-6 flex flex-wrap gap-3">
              {session ? (
                <Suspense fallback={null}>
                  <HomeOrganizeButton label={t("organize")} />
                </Suspense>
              ) : (
                <Link
                  href={NEW_TRIP_LOGIN_HREF}
                  data-track="home-organize"
                  className="group inline-flex h-12 items-center gap-3 rounded-full bg-white py-1 pl-6 pr-1.5 text-sm font-semibold text-ink transition-colors hover:bg-white/90"
                >
                  {t("organize")} <ArrowBadge direction="right" className="size-9" />
                </Link>
              )}
              <Link
                href={session ? "/#trips" : JOIN_TRIP_LOGIN_HREF}
                data-track="home-join"
                className="group inline-flex h-12 items-center gap-3 rounded-full py-1 pl-6 pr-1.5 text-sm font-semibold text-white ring-1 ring-white/40 backdrop-blur-md transition-colors hover:bg-white/10"
              >
                <MapPinned className="size-4" /> {t("join")} <ArrowBadge direction="right" tone="light" className="size-9" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* QUOTES: three travel photos, each with a famous line about travel. Decorative, not navigation. */}
      <section aria-label={t("quotesLabel")} className="grid gap-3 sm:gap-4 md:grid-cols-3">
        {QUOTES.map((q) => (
          <figure
            key={q.key}
            className="group relative isolate flex min-h-[22rem] flex-col justify-end overflow-hidden rounded-[2rem] p-7 text-white sm:p-8 lg:min-h-[26rem]"
          >
            <Image
              src={q.photo}
              alt={t(`quotes.${q.key}.alt`)}
              fill
              placeholder="blur"
              sizes="(max-width: 768px) 100vw, 33vw"
              className="-z-20 object-cover transition-transform duration-[1.2s] ease-out group-hover:scale-105"
            />
            <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-t from-black/85 via-black/35 to-black/5" />
            <span aria-hidden className="font-serif text-8xl leading-none text-primary">&ldquo;</span>
            <blockquote className="-mt-6 font-serif text-[1.9rem] leading-[1.12] text-balance sm:text-[2.2rem]">
              {t(`quotes.${q.key}.text`)}
            </blockquote>
            <figcaption className="mt-5 flex items-center gap-3 text-xs font-medium uppercase tracking-[0.2em] text-white/75">
              <span aria-hidden className="h-px w-8 bg-primary" />
              {q.author}
            </figcaption>
          </figure>
        ))}
      </section>

      {/* TRIPS: sticky photo panel on wide screens, the live feed beside it. */}
      <section id="trips" className="scroll-mt-4 rounded-[2rem] bg-card p-5 sm:p-8 lg:p-10">
        <FeedCounterProvider initial={{ filtered: hasFilters(filters), total: feed?.total }}>
        <div className="grid gap-8 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)] xl:grid-cols-[minmax(0,24rem)_minmax(0,1fr)] xl:gap-12">
          <div className="lg:sticky lg:top-6 lg:self-start">
            <p className="text-sm font-medium text-primary">{t("upcoming")}</p>
            <h2 className="mt-2 break-words text-4xl font-semibold tracking-tight sm:text-5xl">{t("tripsHeading")}</h2>
            <p className="mt-4 text-muted-foreground">{t("tripsBody")}</p>
            <FeedCounter destinations={cities.length} />
            <div className="relative mt-8 hidden aspect-[4/5] overflow-hidden rounded-[1.5rem] lg:block">
              <Image
                src={bridgePhoto}
                alt={t("bridgeAlt")}
                fill
                placeholder="blur"
                sizes="24rem"
                className="object-cover"
              />
            </div>
          </div>
          <div className="min-w-0">
            <FeedClient
              initialTrips={feed?.trips ?? []}
              initialCursor={feed?.nextCursor ?? null}
              initialTotal={feed?.total}
              initialFilters={filters}
              places={places}
              serverNow={feed?.now ?? new Date().toISOString()}
              initialError={feed === null}
              citiesError={citiesResult.status === "rejected"}
            />
          </div>
        </div>
        </FeedCounterProvider>
      </section>

      {/* ABOUT */}
      <section id="about" className="scroll-mt-4 rounded-[2rem] bg-card p-5 sm:p-8 lg:p-10">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
          <div className="flex min-w-0 flex-col">
            <h2 className="text-sm font-medium text-primary">{t("aboutLabel")}</h2>
            <p className="mt-4 break-words text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">
              {t("aboutLead")}
            </p>
            <p className="mt-5 max-w-lg text-muted-foreground">{t("aboutBody")}</p>
            <p className="mt-3 max-w-lg text-muted-foreground">{t("aboutBody2")}</p>
            <ul className="mt-6 grid gap-3 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
              {ABOUT_STATS.map(({ key, Icon }) => (
                <li key={key} className="flex items-start gap-3 rounded-2xl bg-muted p-4 text-sm font-medium">
                  <Icon aria-hidden className="mt-0.5 size-5 shrink-0 text-primary" />
                  <span className="min-w-0 break-words">{t(key)}</span>
                </li>
              ))}
            </ul>
            <a
              href="#trips"
              data-track="about-explore-trips"
              className="mt-6 inline-flex self-start rounded-md text-sm font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary lg:mt-auto lg:pt-6"
            >
              {t("aboutExplore")}
            </a>
          </div>
          <div className="relative min-h-64 overflow-hidden rounded-[1.5rem] lg:min-h-[28rem]">
            <Image
              src={roadtripPhoto}
              alt={t("roadtripAlt")}
              fill
              placeholder="blur"
              sizes="(max-width: 1024px) 100vw, 55vw"
              className="object-cover"
            />
          </div>
        </div>

        <div className="mt-10 grid gap-3 sm:gap-4 md:grid-cols-3">
          {[
            { n: "01", title: t("stepOrganizeTitle"), text: t("stepOrganizeText"), photo: desertRoadPhoto },
            { n: "02", title: t("stepDiscoverTitle"), text: t("stepDiscoverText"), photo: forestPeaksPhoto },
            { n: "03", title: t("stepTravelTitle"), text: t("stepTravelText"), photo: crewPhoto },
          ].map((f) => (
            <div
              key={f.n}
              className="group relative isolate flex min-h-80 flex-col justify-between overflow-hidden rounded-[1.5rem] p-6 text-white"
            >
              <Image
                src={f.photo}
                alt=""
                fill
                placeholder="blur"
                sizes="(max-width: 768px) 100vw, 33vw"
                className="-z-20 object-cover transition-transform duration-500 group-hover:scale-105 motion-reduce:transition-none"
              />
              <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-t from-black/85 via-black/45 to-black/15" />
              <span className="self-start rounded-full bg-white/20 px-3 py-1 text-sm font-semibold text-white backdrop-blur-md">
                {f.n}
              </span>
              <div>
                <h3 className="break-words text-xl font-semibold tracking-tight">{f.title}</h3>
                <p className="mt-2 text-sm text-white/85">{f.text}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-12">
          <h3 className="text-2xl font-semibold tracking-tight sm:text-3xl">{t("whyHeading")}</h3>
          <div className="mt-6 grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-4">
            {WHY.map(({ key, Icon, tint }) => (
              <div
                key={key}
                className="rounded-[1.5rem] border border-border bg-card p-6 shadow-sm transition hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-md motion-reduce:transition-none motion-reduce:hover:translate-y-0"
              >
                <span className={cn("flex size-11 items-center justify-center rounded-full", tint)}>
                  <Icon aria-hidden className="size-5" />
                </span>
                <h4 className="mt-5 break-words text-lg font-semibold tracking-tight">{t(`why.${key}.title`)}</h4>
                <p className="mt-2 text-sm text-muted-foreground">{t(`why.${key}.text`)}</p>
              </div>
            ))}
          </div>
        </div>

        <div id="faq" className="mt-12 scroll-mt-4">
          <h3 className="text-2xl font-semibold tracking-tight sm:text-3xl">{t("faqHeading")}</h3>
          <div className="mt-6 space-y-3">
            {FAQ.map((key, i) => (
              <details key={key} className="group rounded-[1.5rem] bg-muted px-6 py-4 open:pb-5">
                <summary
                  data-track={`faq-${i + 1}`}
                  className="flex cursor-pointer list-none items-center justify-between gap-4 rounded-lg font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden"
                >
                  <span className="min-w-0 break-words">{t(`faq.${key}.q`)}</span>
                  <ChevronDown aria-hidden className="size-5 shrink-0 text-primary transition-transform group-open:rotate-180" />
                </summary>
                <p className="mt-3 max-w-3xl text-sm text-muted-foreground">{t(`faq.${key}.a`)}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* CONTACT */}
      <section
        id="contact"
        className="warm grid scroll-mt-4 gap-10 rounded-[2rem] bg-sand bg-gradient-to-br from-primary/15 via-transparent to-primary/5 p-7 text-foreground ring-1 ring-primary/10 sm:p-10 md:grid-cols-2 md:items-center lg:gap-16"
      >
        <div className="min-w-0">
          <span className="inline-block rounded-full bg-primary/10 px-4 py-1.5 text-xs font-medium text-foreground">{t("contactBadge")}</span>
          <h2 className="mt-5 break-words text-4xl font-semibold tracking-tight sm:text-5xl">{t("contactHeading")}</h2>
          <p className="mt-4 max-w-md text-lg text-foreground/75">{t("contactBody")}</p>
          <ul className="mt-8 space-y-4">
            <li className="flex items-center gap-4">
              <ContactIcon><Mail aria-hidden className="size-5" /></ContactIcon>
              <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
                <span className="min-w-0">
                  <span className="block text-xs text-foreground/70">{t("emailLabel")}</span>
                  <a href={`mailto:${CONTACT_EMAIL}`} data-track="contact-email" className="text-sm font-medium break-all sm:text-base underline-offset-4 hover:text-primary hover:underline">
                    {CONTACT_EMAIL}
                  </a>
                </span>
                <CopyEmailButton email={CONTACT_EMAIL} />
              </div>
            </li>
            <li className="flex items-center gap-4">
              <ContactIcon><Phone aria-hidden className="size-5" /></ContactIcon>
              <span>
                <span className="block text-xs text-foreground/70">{t("phoneLabel")}</span>
                <a href={`tel:${CONTACT_PHONE_HREF}`} data-track="contact-phone" className="font-medium underline-offset-4 hover:text-primary hover:underline">
                  {CONTACT_PHONE}
                </a>
              </span>
            </li>
            <li className="flex items-center gap-4">
              <ContactIcon><CircleQuestionMark aria-hidden className="size-5" /></ContactIcon>
              <a href="#faq" data-track="contact-jump-faq" className="font-medium underline-offset-4 hover:text-primary hover:underline">
                {t("jumpFaq")}
              </a>
            </li>
          </ul>
          <p className="mt-8 mb-3 text-sm font-medium">{t("followUs")}</p>
          <SocialLinks track="contact" className="bg-card text-primary shadow-sm ring-1 ring-primary/15 hover:bg-primary hover:text-primary-foreground" />
          <p className="mt-8 text-xs text-foreground/70">{t("demoNotice")}</p>
        </div>
        <div className="relative min-w-0 rounded-[1.5rem] bg-card p-6 text-card-foreground shadow-xl shadow-primary/10 sm:p-8">
          <ContactForm />
        </div>
      </section>
    </main>
  );
}

function ContactIcon({ children }: { children: React.ReactNode }) {
  return <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">{children}</span>;
}
