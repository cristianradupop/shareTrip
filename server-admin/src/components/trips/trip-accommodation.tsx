import { getTranslations } from "next-intl/server";
import { enumLabel } from "@/i18n/enum-label";
import type { AccommodationView } from "@/lib/trip-detail";

/** The accommodation block of the trip page; renders nothing when the organizer gave no details. */
export async function TripAccommodation({ view }: { view: AccommodationView | null }) {
  if (!view) return null;
  const [t, tEnums] = await Promise.all([getTranslations("trip.accommodation"), getTranslations("enums")]);

  if (view.own) {
    return (
      <section className="mt-8">
        <h2 className="text-sm font-medium text-primary">{t("title")}</h2>
        <p className="mt-3">{t("own")}</p>
      </section>
    );
  }

  const rows: { key: string; label: string; value: React.ReactNode }[] = [];
  if (view.type) rows.push({ key: "type", label: t("type"), value: enumLabel(tEnums, "accommodationType", view.type) });
  if (view.stars !== null) rows.push({ key: "stars", label: t("stars"), value: t("starsValue", { count: view.stars }) });
  if (view.roomType) rows.push({ key: "roomType", label: t("roomType"), value: enumLabel(tEnums, "roomType", view.roomType) });
  if (view.facilities.length > 0) {
    rows.push({ key: "facilities", label: t("facilities"), value: view.facilities.map((f) => enumLabel(tEnums, "facility", f)).join(", ") });
  }
  if (view.location) rows.push({ key: "location", label: t("location"), value: view.location });
  if (view.link && view.linkHost) {
    rows.push({
      key: "link",
      label: t("link"),
      value: (
        <a
          href={view.link}
          target="_blank"
          rel="nofollow noopener noreferrer ugc"
          data-track="trip-accommodation-link"
          className="text-primary hover:underline"
        >
          {view.linkHost}
        </a>
      ),
    });
  }

  return (
    <section className="mt-8">
      <h2 className="text-sm font-medium text-primary">{t("title")}</h2>
      <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
        {rows.map((r) => (
          <div key={r.key} className="col-span-2 grid grid-cols-subgrid items-baseline">
            <dt className="text-muted-foreground">{r.label}</dt>
            <dd className="min-w-0 break-words font-medium">{r.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
