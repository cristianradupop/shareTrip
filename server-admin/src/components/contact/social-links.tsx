import { useTranslations } from "next-intl";
import { SOCIAL_URLS } from "@/lib/contact-info";
import { cn } from "@/lib/utils";

// lucide-react has no brand icons any more, so the two glyphs are drawn here.
const ICONS = {
  facebook: <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" />,
  instagram: (
    <>
      <rect width="20" height="20" x="2" y="2" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <path d="M17.5 6.5h.01" />
    </>
  ),
};

/** Facebook and Instagram icon buttons; `track` prefixes the analytics ids, `className` colors each button. */
export function SocialLinks({ track, className }: { track: string; className?: string }) {
  const t = useTranslations("footer");
  return (
    <ul className="flex gap-3">
      {(["facebook", "instagram"] as const).map((network) => (
        <li key={network}>
          <a
            href={SOCIAL_URLS[network]}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={t(network)}
            data-track={`${track}-${network}`}
            className={cn(
              "flex size-11 items-center justify-center rounded-full transition duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current motion-safe:hover:-translate-y-0.5 motion-safe:hover:scale-105",
              className,
            )}
          >
            <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="size-5">
              {ICONS[network]}
            </svg>
          </a>
        </li>
      ))}
    </ul>
  );
}
