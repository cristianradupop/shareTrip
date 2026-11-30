import type { Metadata } from "next";
import { IdVerificationCard } from "@/components/profile/id-verification-card";
import { ProfileCard } from "@/components/profile/profile-card";
import { apiGet } from "@/lib/api";
import { requireUser } from "@/lib/session";
import type { IdVerificationView } from "server-app/shared";

export const metadata: Metadata = { title: "My Profile" };

export default async function JoinerProfilePage() {
  const user = await requireUser();
  const { verification } = await apiGet<{ verification: IdVerificationView | null }>("/api/profile/verification");

  return (
    <div className="space-y-6">
      <header>
        <p className="text-sm font-medium text-primary">Your account</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight sm:text-4xl">My Profile</h1>
        <p className="mt-2 text-sm text-muted-foreground">Your traveler details and contact information.</p>
      </header>
      <ProfileCard
        verified={Boolean(verification?.verified)}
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
