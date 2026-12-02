import { ChevronDown, MapPinned, MessagesSquare, ShieldCheck, UserCheck, Wallet } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ArrowBadge } from "@/components/arrow-badge";
import { ContactForm } from "@/components/contact/contact-form";
import { CopyEmailButton } from "@/components/contact/copy-email-button";
import { MainNav } from "@/components/main-nav";
import { FeedClient } from "@/components/trips/feed-client";
import { apiGet } from "@/lib/api";
import type { FeedTrip } from "server-app/shared";
import { cn } from "@/lib/utils";
import bridgePhoto from "../../../public/photos/bridge.jpg";
import alpsPhoto from "../../../public/photos/alps-clouds.jpg";
import boatLakePhoto from "../../../public/photos/boat-lake.jpg";
import heroPhoto from "../../../public/photos/hero.jpg";
import roadtripPhoto from "../../../public/photos/roadtrip.jpg";
import tentPhoto from "../../../public/photos/tent.jpg";

// The quote text and the photo alt come from the messages (home.quotes.<key>); the authors' names stay as they are.
const QUOTES = [
  { key: "augustine", author: "Saint Augustine", photo: boatLakePhoto },
  { key: "hillary", author: "Sir Edmund Hillary", photo: alpsPhoto },
  { key: "tolkien", author: "J.R.R. Tolkien", photo: tentPhoto },
] as const;

const WHY = [
  { key: "verified", Icon: ShieldCheck },
  { key: "budget", Icon: Wallet },
  { key: "messaging", Icon: MessagesSquare },
  { key: "control", Icon: UserCheck },
] as const;

const FAQ = ["join", "booking", "verify", "ratings"] as const;

const CONTACT_EMAIL = "contact@triptogether.example";

export default async function HomePage({ searchParams }: PageProps<"/">) {
  const { forbidden } = await searchParams;
  const t = await getTranslations("home");
  let feed: { trips: FeedTrip[]; nextCursor: string | null; now: string } | null = null;
  let cities: string[] = [];
  // The landing must render even when the feed is down; the island shows an error with Retry.
  const [pageResult, citiesResult] = await Promise.allSettled([
    apiGet<{ trips: FeedTrip[]; nextCursor: string | null; now: string }>("/api/feed"),
    apiGet<{ cities: string[] }>("/api/feed/cities"),
  ]);
  if (pageResult.status === "fulfilled") feed = pageResult.value;
  if (citiesResult.status === "fulfilled") cities = citiesResult.value.cities;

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
              <Link
                href="/organizer"
                className="group inline-flex h-12 items-center gap-3 rounded-full bg-white py-1 pl-6 pr-1.5 text-sm font-semibold text-ink transition-colors hover:bg-white/90"
              >
                {t("organize")} <ArrowBadge direction="right" className="size-9" />
              </Link>
              <Link
                href="/joiner"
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
        <div className="grid gap-8 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)] xl:grid-cols-[minmax(0,24rem)_minmax(0,1fr)] xl:gap-12">
          <div className="lg:sticky lg:top-6 lg:self-start">
            <p className="text-sm font-medium text-primary">{t("upcoming")}</p>
            <h2 className="mt-2 break-words text-4xl font-semibold tracking-tight sm:text-5xl">{t("tripsHeading")}</h2>
            <p className="mt-4 text-muted-foreground">{t("tripsBody")}</p>
            {cities.length > 0 && (
              <p className="mt-6 flex items-baseline gap-3">
                <span className="text-4xl font-semibold text-primary">{cities.length}</span>
                <span className="text-sm text-muted-foreground">{t("destinations", { count: cities.length })}</span>
              </p>
            )}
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
              cities={cities}
              serverNow={feed?.now ?? new Date().toISOString()}
              initialError={feed === null}
              citiesError={citiesResult.status === "rejected"}
            />
          </div>
        </div>
      </section>

      {/* ABOUT */}
      <section id="about" className="scroll-mt-4 rounded-[2rem] bg-card p-5 sm:p-8 lg:p-10">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
          <div>
            <h2 className="text-sm font-medium text-primary">{t("aboutLabel")}</h2>
            <p className="mt-4 break-words text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">
              {t("aboutLead")}
            </p>
            <p className="mt-5 max-w-lg text-muted-foreground">{t("aboutBody")}</p>
          </div>
          <div className="relative min-h-64 overflow-hidden rounded-[1.5rem]">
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
            { n: "01", title: t("stepOrganizeTitle"), text: t("stepOrganizeText") },
            { n: "02", title: t("stepDiscoverTitle"), text: t("stepDiscoverText") },
            { n: "03", title: t("stepTravelTitle"), text: t("stepTravelText") },
          ].map((f, i) => (
            <div
              key={f.n}
              className={cn(
                "flex min-h-52 flex-col justify-between rounded-[1.5rem] p-6",
                i === 1 ? "bg-ink text-ink-foreground" : "bg-muted",
              )}
            >
              <span className={cn("text-sm font-medium", i === 1 ? "text-primary" : "text-primary")}>{f.n}</span>
              <div>
                <h3 className="text-xl font-semibold tracking-tight">{f.title}</h3>
                <p className={cn("mt-2 text-sm", i === 1 ? "text-ink-foreground/70" : "text-muted-foreground")}>
                  {f.text}
                </p>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-12">
          <h3 className="text-2xl font-semibold tracking-tight sm:text-3xl">{t("whyHeading")}</h3>
          <div className="mt-6 grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-4">
            {WHY.map(({ key, Icon }) => (
              <div key={key} className="rounded-[1.5rem] border border-border p-6">
                <span className="flex size-11 items-center justify-center rounded-full bg-primary/10 text-primary">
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
        className="grid scroll-mt-4 gap-10 rounded-[2rem] bg-primary p-7 text-primary-foreground sm:p-10 md:grid-cols-2 md:items-center lg:gap-16"
      >
        <div className="min-w-0">
          <span className="inline-block rounded-full bg-white/15 px-4 py-1.5 text-xs font-medium">{t("contactBadge")}</span>
          <h2 className="mt-5 break-words text-4xl font-semibold tracking-tight sm:text-5xl">{t("contactHeading")}</h2>
          <p className="mt-4 max-w-md text-lg text-primary-foreground/85">{t("contactBody")}</p>
          <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-4">
            <CopyEmailButton email={CONTACT_EMAIL} />
            <a
              href="#faq"
              data-track="contact-jump-faq"
              className="rounded-md text-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              {t("jumpFaq")}
            </a>
          </div>
          <p className="mt-3 break-all text-sm text-primary-foreground/80">{CONTACT_EMAIL}</p>
          <p className="mt-8 text-xs text-primary-foreground/75">{t("demoNotice")}</p>
        </div>
        <div className="relative min-w-0 rounded-[1.5rem] bg-card p-6 text-card-foreground sm:p-8">
          <ContactForm />
        </div>
      </section>
    </main>
  );
}
