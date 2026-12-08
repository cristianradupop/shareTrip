"use client";

import { Pencil } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { INTL_LOCALE, type Locale } from "@/i18n/config";
import { formatDay } from "@/lib/format";
import { ProfileForm } from "@/components/profile/profile-form";
import { Button } from "@/components/ui/button";
import { UserAvatar } from "@/components/user-menu";
import { VerifiedBadge } from "@/components/verified-badge";
import { enumLabel } from "@/i18n/enum-label";
import type { AccountGender, TravelStyle } from "server-app/shared";

type ProfileCardProps = {
  traveler: { bio: string | null; travelStyles: TravelStyle[] };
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

export function ProfileCard({ user, traveler, verified = false }: ProfileCardProps & { verified?: boolean }) {
  const t = useTranslations("profile.card");
  const tGender = useTranslations("enums");
  const tStyle = useTranslations("enums.travelStyle");
  const locale = useLocale() as Locale;
  const [editing, setEditing] = useState(false);

  const rows: [string, string][] = [
    [t("username"), user.username ? `@${user.username}` : t("notSet")],
    [t("email"), user.email],
    [t("phone"), user.phone || t("notAdded")],
    [t("address"), user.address || t("notAdded")],
    [t("birthDate"), user.birthDate ? formatDay(user.birthDate, INTL_LOCALE[locale]) : t("notAdded")],
    [t("gender"), user.gender ? enumLabel(tGender, "accountGender", user.gender) : t("notSet")],
  ];

  return (
    <section className="max-w-3xl space-y-6 rounded-2xl border bg-card p-6 sm:p-8">
      <div className="flex flex-wrap items-center gap-4">
        <UserAvatar name={user.name} image={user.image} className="size-16" />
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-x-2 text-lg font-semibold">
            {user.name} <VerifiedBadge verified={verified} />
          </p>
          <p className="text-sm text-muted-foreground">{t("traveler")}</p>
        </div>
        {!editing && (
          <Button type="button" variant="outline" data-track="profile-edit" onClick={() => setEditing(true)}>
            <Pencil /> {t("edit")}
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
          bio={traveler.bio ?? ""}
          travelStyles={traveler.travelStyles}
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
            <div className="grid gap-1 py-3 sm:grid-cols-[12rem_1fr] sm:gap-4">
              <dt className="text-muted-foreground">{t("bio")}</dt>
              <dd className="whitespace-pre-line break-words font-medium">{traveler.bio || t("nothingYet")}</dd>
            </div>
            <div className="grid gap-1 py-3 sm:grid-cols-[12rem_1fr] sm:gap-4">
              <dt className="text-muted-foreground">{t("styles")}</dt>
              <dd className="font-medium">
                {traveler.travelStyles.length ? traveler.travelStyles.map((style) => tStyle(style)).join(", ") : t("nothingYet")}
              </dd>
            </div>
          </dl>
          <p className="text-sm text-muted-foreground">{t("readOnly")}</p>
        </>
      )}
    </section>
  );
}
