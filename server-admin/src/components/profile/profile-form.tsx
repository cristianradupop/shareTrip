"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ImagePlus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { FormField } from "@/components/form-field";
import { UserAvatar } from "@/components/user-menu";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useValidationMessage } from "@/i18n/validation";
import { clientFetch } from "@/lib/client-api";
import { cn } from "cn";
import {
  ACCOUNT_GENDER_OPTIONS,
  type AccountGender,
  BIO_MAX,
  birthDateBounds,
  PHOTO_MAX_BYTES,
  PHOTO_TYPES,
  profileFormSchema,
  type ProfileInput,
  TRAVEL_STYLES,
  type TravelStyle,
} from "server-app/shared";

type ProfileFormProps = {
  firstName: string;
  lastName: string;
  phone: string;
  address: string;
  birthDate: string;
  gender: AccountGender | null;
  image: string | null;
  bio: string;
  travelStyles: TravelStyle[];
  onCancel: () => void;
  onSaved: () => void;
};

export function ProfileForm({ firstName, lastName, phone, address, birthDate, gender, image, bio, travelStyles, onCancel, onSaved }: ProfileFormProps) {
  const t = useTranslations("profile.form");
  const tGender = useTranslations("enums.accountGender");
  const tStyle = useTranslations("enums.travelStyle");
  const vm = useValidationMessage();
  const genderItems = ACCOUNT_GENDER_OPTIONS.map((item) => ({ value: item.value, label: tGender(item.value) }));
  const fileRef = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const [birthBounds] = useState(() => birthDateBounds());
  const resolverSchema = useMemo(() => profileFormSchema(birthDate), [birthDate]);
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<"photoType" | "photoSize" | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  // Styles live outside react-hook-form so "changed" is a plain comparison with the saved list.
  const [styles, setStyles] = useState<TravelStyle[]>(travelStyles);
  const stylesDirty = styles.join() !== travelStyles.join();
  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors, dirtyFields, isDirty, isSubmitting, isValid },
  } = useForm<ProfileInput>({
    resolver: zodResolver(resolverSchema),
    mode: "onChange",
    defaultValues: { firstName, lastName, phone, address, birthDate, gender: gender ?? undefined, bio },
  });
  const bioLength = (useWatch({ control, name: "bio" }) ?? "").length;

  useEffect(() => {
    reset({ firstName, lastName, phone, address, birthDate, gender: gender ?? undefined, bio });
  }, [address, bio, birthDate, firstName, gender, lastName, phone, reset]);

  function toggleStyle(style: TravelStyle) {
    setStyles((current) => TRAVEL_STYLES.filter((s) => (s === style ? !current.includes(s) : current.includes(s))));
  }

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  function onPhotoChange(file: File | undefined) {
    if (!file) return;
    if (!PHOTO_TYPES.some((type) => type === file.type)) {
      setPhoto(null);
      setPreview(null);
      setPhotoError("photoType");
      return;
    }
    if (file.size > PHOTO_MAX_BYTES) {
      setPhoto(null);
      setPreview(null);
      setPhotoError("photoSize");
      return;
    }
    setPhotoError(null);
    setPhoto(file);
    setPreview(URL.createObjectURL(file));
  }

  async function onSubmit(values: ProfileInput) {
    setServerError(null);
    const form = new FormData();
    for (const [key, value] of Object.entries(values)) {
      if (key === "bio" || key === "travelStyles") continue;
      if (value !== undefined) form.set(key, String(value));
    }
    // Only changed values are sent, so a failed read of the saved profile can never wipe them.
    if (dirtyFields.bio) form.set("bio", values.bio ?? "");
    if (stylesDirty) {
      if (styles.length === 0) form.append("travelStyles", "");
      for (const style of styles) form.append("travelStyles", style);
    }
    if (photo) form.set("photo", photo);

    const result = await clientFetch<{ verificationCleared?: boolean }>("/api/profile", { method: "PATCH", form });
    if (!result.ok) {
      setServerError(result.error);
      return;
    }
    setPhoto(null);
    setPreview(null);
    setPhotoError(null);
    reset(values);
    toast.success(t("saved"));
    if (result.verificationCleared) {
      toast.warning(t("verificationCleared"));
    }
    router.refresh();
    onSaved();
  }

  const canSave = isValid && (isDirty || stylesDirty || photo !== null) && !photoError && !isSubmitting;
  const displayName = `${firstName} ${lastName}`.trim();

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-7" noValidate>
      <section className="space-y-4">
        <div>
          <h2 className="text-lg font-semibold">{t("personalTitle")}</h2>
          <p className="text-sm text-muted-foreground">{t("personalHint")}</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label={t("firstName")} htmlFor="firstName" error={vm(errors.firstName?.message)} invalid={Boolean(errors.firstName)}>
            <Input id="firstName" autoComplete="given-name" aria-invalid={Boolean(errors.firstName)} {...register("firstName")} />
          </FormField>
          <FormField label={t("lastName")} htmlFor="lastName" error={vm(errors.lastName?.message)} invalid={Boolean(errors.lastName)}>
            <Input id="lastName" autoComplete="family-name" aria-invalid={Boolean(errors.lastName)} {...register("lastName")} />
          </FormField>
          <FormField label={t("phone")} htmlFor="phone" error={vm(errors.phone?.message)} invalid={Boolean(errors.phone)}>
            <Input id="phone" type="tel" placeholder="+40712345678" autoComplete="tel" aria-invalid={Boolean(errors.phone)} {...register("phone")} />
          </FormField>
          <FormField label={t("address")} htmlFor="address" error={vm(errors.address?.message)} invalid={Boolean(errors.address)}>
            <Input id="address" autoComplete="street-address" aria-invalid={Boolean(errors.address)} {...register("address")} />
          </FormField>
          <FormField label={t("birthDate")} htmlFor="birthDate" error={vm(errors.birthDate?.message)} invalid={Boolean(errors.birthDate)}>
            <Input
              id="birthDate"
              type="date"
              min={birthBounds.min}
              max={birthBounds.max}
              autoComplete="bday"
              aria-invalid={Boolean(errors.birthDate)}
              {...register("birthDate")}
            />
          </FormField>
          <FormField label={t("gender")} htmlFor="gender">
            <Controller
              control={control}
              name="gender"
              render={({ field }) => (
                <Select
                  items={genderItems}
                  value={field.value ?? null}
                  onValueChange={(value) => field.onChange(value ?? undefined)}
                  onOpenChange={(open) => !open && field.onBlur()}
                >
                  <SelectTrigger id="gender" className="w-full" data-track="profile-gender" aria-label={t("gender")}>
                    <SelectValue placeholder={t("genderPlaceholder")} />
                  </SelectTrigger>
                  <SelectContent>
                    {genderItems.map((item) => (
                      <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </FormField>
        </div>
      </section>

      <section className="space-y-4 border-t pt-6">
        <div>
          <h2 className="text-lg font-semibold">{t("aboutTitle")}</h2>
          <p className="text-sm text-muted-foreground">{t("aboutHint")}</p>
        </div>
        <FormField label={t("bio")} htmlFor="bio" error={vm(errors.bio?.message)} invalid={Boolean(errors.bio)}>
          <Textarea id="bio" rows={4} maxLength={BIO_MAX} data-track="profile-bio" aria-invalid={Boolean(errors.bio)} {...register("bio")} />
          <p className="text-right text-xs text-muted-foreground">{t("bioCount", { count: bioLength, max: BIO_MAX })}</p>
        </FormField>
        <div role="group" aria-labelledby="travel-styles-label" className="space-y-2">
          <p id="travel-styles-label" className="text-sm font-medium">{t("styles")}</p>
          <div className="flex flex-wrap gap-2">
            {TRAVEL_STYLES.map((style) => {
              const selected = styles.includes(style);
              return (
                <button
                  key={style}
                  type="button"
                  aria-pressed={selected}
                  data-track={`profile-style-${style}`}
                  onClick={() => toggleStyle(style)}
                  className={cn(
                    "rounded-full border px-3.5 py-1.5 text-sm transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                    selected ? "border-primary bg-primary text-primary-foreground" : "bg-transparent hover:bg-muted",
                  )}
                >
                  {tStyle(style)}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      <section className="space-y-4 border-t pt-6">
        <div>
          <h2 className="text-lg font-semibold">{t("photoTitle")}</h2>
          <p className="text-sm text-muted-foreground">{t("photoHint")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <UserAvatar name={displayName} image={preview ?? image} className="size-16" />
          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png"
            className="hidden"
            onChange={(event) => onPhotoChange(event.target.files?.[0])}
          />
          <Button type="button" variant="outline" data-track="profile-change-photo" onClick={() => fileRef.current?.click()}>
            <ImagePlus /> {photo ? t("choosePhotoAgain") : t("changePhoto")}
          </Button>
          {photo && <span className="text-sm text-muted-foreground">{photo.name}</span>}
        </div>
        {photoError && <p className="text-sm text-destructive" role="alert">{t(photoError)}</p>}
      </section>

      {serverError && <p className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive" role="alert">{vm(serverError)}</p>}

      <div className="flex flex-wrap gap-3">
        <Button type="submit" size="lg" data-track="profile-save" disabled={!canSave}>
          {isSubmitting ? t("saving") : t("save")}
        </Button>
        <Button type="button" size="lg" variant="outline" data-track="profile-cancel" onClick={onCancel} disabled={isSubmitting}>
          {t("cancel")}
        </Button>
      </div>
    </form>
  );
}
