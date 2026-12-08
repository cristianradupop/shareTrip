import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { UserAvatar } from "@/components/user-menu";
import { VerifiedBadge } from "@/components/verified-badge";
import type { TripParticipant } from "server-app/shared";

/** Members who joined the trip (not the organizer), each linking to their traveler profile. */
export async function TripParticipants({ participants }: { participants: TripParticipant[] }) {
  const [t, tStyle] = await Promise.all([getTranslations("trip"), getTranslations("enums.travelStyle")]);
  return (
    <div className="mt-8">
      <h2 className="text-sm font-medium text-primary">{t("participants")}</h2>
      {participants.length ? (
        <ul className="mt-3 space-y-3">
          {participants.map((p) => (
            <li key={p.id}>
              <Link
                href={`/organizers/${p.id}`}
                prefetch={false}
                data-track="trip-participant"
                // Screen readers get just the name, not every style chip inside the link.
                aria-label={p.name}
                className="flex items-center gap-3 rounded-[1.5rem] p-2 hover:bg-muted"
              >
                <UserAvatar name={p.name} image={p.image} className="size-10" />
                <div className="min-w-0">
                  <p className="flex items-center gap-2 font-medium">
                    <span className="truncate">{p.name}</span>
                    <VerifiedBadge verified={p.verified} />
                  </p>
                  {p.travelStyles.length > 0 && (
                    <ul className="mt-1 flex flex-wrap gap-1.5">
                      {p.travelStyles.map((style) => (
                        <li key={style} className="rounded-full border px-2.5 py-0.5 text-xs">
                          {tStyle(style)}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-muted-foreground">{t("noParticipants")}</p>
      )}
    </div>
  );
}
