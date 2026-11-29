import type { Metadata } from "next";
import { ProfileCard } from "@/components/profile/profile-card";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "My Profile" };

export default async function ProfilePage() {
  const user = await requireUser();

  return (
    <div className="space-y-6 pt-2">
      <h1 className="text-3xl font-bold tracking-tight">My Profile</h1>
      <ProfileCard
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
    </div>
  );
}
