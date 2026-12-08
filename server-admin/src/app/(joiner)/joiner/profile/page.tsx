import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { IdVerificationCard } from "@/components/profile/id-verification-card";
import { ProfileCard } from "@/components/profile/profile-card";
import { apiGet } from "@/lib/api";
import { requireUser } from "@/lib/session";
import type { IdVerificationView, OrganizerPageResponse } from "server-app/shared";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("joiner.meta"))("profile") };
}

export default async function JoinerProfilePage() {
  const user = await requireUser();
  const t = await getTranslations("joiner.profile");
  const [{ verification }, traveler] = await Promise.all([
    apiGet<{ verification: IdVerificationView | null }>("/api/profile/verification"),
    apiGet<OrganizerPageResponse>(`/api/organizers/${user.id}?size=1`).then(
      ({ organizer }) => ({ bio: organizer.bio, travelStyles: organizer.travelStyles }),
      () => ({ bio: null, travelStyles: [] }),
    ),
  ]);

  return (
    <div className="space-y-6">
      <header>
        <p className="text-sm font-medium text-primary">{t("eyebrow")}</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight sm:text-4xl">{t("title")}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{t("lead")}</p>
      </header>
      <ProfileCard
        verified={Boolean(verification?.verified)}
        traveler={traveler}
        user={{
          name: user.name,
          username: user.username,
          email: user.email,
          firstName: user.firstName,
          lastName: user.lastName,
          phone: user.phone,
          address: user.address,
          birthDate: user.birthDate,
          gender: user.gender,
          image: user.image,
        }}
      />
      <IdVerificationCard verification={verification} />
    </div>
  );
}
