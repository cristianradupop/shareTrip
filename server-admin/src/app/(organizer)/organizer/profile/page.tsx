import type { Metadata } from "next";
import Link from "next/link";
import { IdVerificationCard } from "@/components/profile/id-verification-card";
import { ProfileCard } from "@/components/profile/profile-card";
import { OrganizerRatingBadge } from "@/components/ratings/organizer-rating-badge";
import { apiGet } from "@/lib/api";
import { requireUser } from "@/lib/session";
import type { IdVerificationView, OrganizerPageResponse } from "server-app/shared";

export const metadata: Metadata = { title: "My Profile" };

export default async function ProfilePage() {
  const user = await requireUser();
  const [{ verification }, { rating, traveler }] = await Promise.all([
    apiGet<{ verification: IdVerificationView | null }>("/api/profile/verification"),
    apiGet<OrganizerPageResponse>(`/api/organizers/${user.id}?size=1`).then(
      ({ organizer }) => ({ rating: organizer.rating, traveler: { bio: organizer.bio, travelStyles: organizer.travelStyles } }),
      () => ({ rating: { averageRating: null, count: 0 }, traveler: { bio: null, travelStyles: [] } }),
    ),
  ]);

  return (
    <div className="space-y-6 pt-2">
      <h1 className="text-3xl font-bold tracking-tight">My Profile</h1>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <OrganizerRatingBadge {...rating} size="md" />
        <Link href={`/organizers/${user.id}`} className="text-sm font-medium text-primary hover:underline">
          View my reviews
        </Link>
      </div>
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
