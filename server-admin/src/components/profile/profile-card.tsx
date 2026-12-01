"use client";

import { Pencil } from "lucide-react";
import { useState } from "react";
import { ProfileForm } from "@/components/profile/profile-form";
import { Button } from "@/components/ui/button";
import { UserAvatar } from "@/components/user-menu";
import { VerifiedBadge } from "@/components/verified-badge";
import { accountGenderLabel } from "@/lib/format";
import type { AccountGender } from "server-app/shared";

type ProfileCardProps = {
  user: {
    name: string;
    username: string | null;
    email: string;
    firstName: string;
    lastName: string;
    phone: string;
    address: string;
    birthDate: string;
    gender: AccountGender | null;
    image: string | null;
  };
};

export function ProfileCard({ user, verified = false }: ProfileCardProps & { verified?: boolean }) {
  const [editing, setEditing] = useState(false);

  const rows: [string, string][] = [
    ["Username", user.username ? `@${user.username}` : "Not set"],
    ["Email", user.email],
    ["Phone", user.phone || "Not added"],
    ["Address", user.address || "Not added"],
    ["Birth date", user.birthDate || "Not added"],
    ["Gender", accountGenderLabel(user.gender) ?? "Not set"],
  ];

  return (
    <section className="max-w-3xl space-y-6 rounded-2xl border bg-card p-6 sm:p-8">
      <div className="flex flex-wrap items-center gap-4">
        <UserAvatar name={user.name} image={user.image} className="size-16" />
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-x-2 text-lg font-semibold">
            {user.name} <VerifiedBadge verified={verified} />
          </p>
          <p className="text-sm text-muted-foreground">TripTogether traveler</p>
        </div>
        {!editing && (
          <Button type="button" variant="outline" onClick={() => setEditing(true)}>
            <Pencil /> Edit
          </Button>
        )}
      </div>
      {editing ? (
        <ProfileForm
          firstName={user.firstName}
          lastName={user.lastName}
          phone={user.phone}
          address={user.address}
          birthDate={user.birthDate}
          gender={user.gender}
          image={user.image}
          onCancel={() => setEditing(false)}
          onSaved={() => setEditing(false)}
        />
      ) : (
        <>
          <dl className="divide-y border-t text-sm">
            {rows.map(([label, value]) => (
              <div key={label} className="grid gap-1 py-3 sm:grid-cols-[12rem_1fr] sm:gap-4">
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="break-words font-medium">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="text-sm text-muted-foreground">Username and email are read-only to protect your sign-in details.</p>
        </>
      )}
    </section>
  );
}
