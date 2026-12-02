import Image from "next/image";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { ArrowBadge } from "@/components/arrow-badge";
import { UserAvatar } from "@/components/user-menu";
import { newOrganizerCopy } from "@/lib/rating";
import alpsPhoto from "../../../public/photos/alps-clouds.jpg";
import balloonsPhoto from "../../../public/photos/balloons.jpg";
import roadtripPhoto from "../../../public/photos/roadtrip.jpg";
import tentPhoto from "../../../public/photos/tent.jpg";

const SLIDES = [balloonsPhoto, roadtripPhoto, tentPhoto, alpsPhoto];
const SLIDE_SECONDS = 6;
/** Every slide starts this far into its cycle (the 6% fade-in of the 24 s loop), so the first photo is visible at once. */
const SLIDE_OFFSET_SECONDS = 1.5;

/** Empty state of the organizer page: a slow photo slideshow (CSS only) with an encouraging message. `children` is the nav row. */
export function NewOrganizerHero({
  name,
  image,
  isSelf,
  children,
}: {
  name: string;
  image: string | null;
  isSelf: boolean;
  children?: ReactNode;
}) {
  const { variant, ctaHref } = newOrganizerCopy(name.split(" ")[0], isSelf);
  const t = useTranslations("organizer");
  const copy =
    variant === "self"
      ? { message: t("heroSelf"), ctaLabel: t("ctaSelf"), ctaHref }
      : { message: t("heroVisitor", { name: name.split(" ")[0] }), ctaLabel: t("ctaVisitor"), ctaHref };
  return (
    <section className="relative isolate flex min-h-[min(80svh,680px)] flex-col overflow-hidden rounded-[2rem] bg-ink text-white">
      {SLIDES.map((photo, i) => (
        <Image
          key={i}
          src={photo}
          alt=""
          fill
          priority={i === 0}
          placeholder="blur"
          sizes="(max-width: 1920px) 100vw, 1920px"
          className="hero-slide -z-20 object-cover"
          style={{ animationDelay: `${i * SLIDE_SECONDS - SLIDE_OFFSET_SECONDS}s` }}
        />
      ))}
      <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-t from-black/85 via-black/35 to-black/55" />
      {children}
      <div className="mt-auto px-5 pb-8 pt-24 sm:px-10 sm:pb-12">
        <div className="flex items-center gap-3">
          <UserAvatar name={name} image={image} className="size-12" />
          <div className="min-w-0">
            <h1 className="truncate text-2xl font-semibold tracking-tight sm:text-3xl">{name}</h1>
            <p className="text-sm text-white/80">{t("newOrganizer")}</p>
          </div>
        </div>
        <p className="mt-6 max-w-2xl text-balance text-3xl font-semibold leading-tight tracking-tight sm:text-5xl">
          {copy.message}
        </p>
        <Link
          href={copy.ctaHref}
          className="group mt-8 inline-flex h-12 items-center gap-3 rounded-full bg-white py-1 pl-6 pr-1.5 text-sm font-semibold text-ink transition-colors hover:bg-white/90"
        >
          {copy.ctaLabel} <ArrowBadge direction="right" className="size-9" />
        </Link>
      </div>
    </section>
  );
}
