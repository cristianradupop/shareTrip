"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ImagePlus, TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { FormField } from "@/components/form-field";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "cn";
import {
  ACCOMMODATION_FACILITIES,
  ACCOMMODATION_LINK_MAX,
  ACCOMMODATION_LOCATION_MAX,
  ACCOMMODATION_TYPES,
  CURRENCIES,
  GENDER_OPTIONS,
  ROOM_TYPES,
  TRANSPORT_OPTIONS,
  TRIP_PHOTO_REQUIRED,
  tripSchema,
  type TripFormInput,
  type TripInput,
} from "server-app/shared";
import { enumLabel } from "@/i18n/enum-label";
import { photoFileError, returnDateError } from "@/lib/trip-form";

const NOT_SPECIFIED = "__none";
const STAR_VALUES = ["1", "2", "3", "4", "5"] as const;

export type TripFormDialogProps = {
  open: boolean;
  title: string;
  description: string;
  submitLabel: string;
  pendingLabel: string;
  initialValues: TripFormInput;
  /** The photo the trip has now (edit), shown until a new one is chosen. */
  currentPhotoUrl?: string | null;
  /** Keep the submit button disabled until a valid photo is chosen (create). */
  photoRequired?: boolean;
  /** Keep the submit button disabled until something changed (edit). */
  requireChanges?: boolean;
  discard: { title: string; description: string; keepLabel: string; discardLabel: string };
  /** Returns an error message to show in the dialog, or null on success (the dialog then closes). */
  onSubmit: (values: TripInput, photo: File | null) => Promise<string | null>;
  onClose: () => void;
};

/** The "Trip details" pop-up shared by create and edit. The form is mounted only while open, so it starts fresh every time. */
export function TripFormDialog(props: TripFormDialogProps) {
  const { open, onClose } = props;
  // Escape and a click outside go through the form's own close request, so typed data asks before it is lost.
  const closeRequest = useRef<(() => void) | null>(null);
  return (
    <Dialog open={open} onOpenChange={(next) => !next && (closeRequest.current ?? onClose)()}>
      <DialogContent
        className="flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden rounded-[2rem] p-0 sm:max-w-4xl"
        showCloseButton={false}
      >
        {open && (
          <TripForm
            {...props}
            onCloseRequestChange={(fn) => {
              closeRequest.current = fn;
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function TripForm({
  title,
  description,
  submitLabel,
  pendingLabel,
  initialValues,
  currentPhotoUrl = null,
  photoRequired = false,
  requireChanges = false,
  discard,
  onSubmit,
  onClose,
  onCloseRequestChange,
}: TripFormDialogProps & { onCloseRequestChange: (fn: (() => void) | null) => void }) {
  const t = useTranslations("organizer.tripForm");
  const tEnums = useTranslations("enums");
  const tAcc = useTranslations("trip.accommodation");
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false); // highlight all invalid fields after a click on the disabled button
  const fileRef = useRef<HTMLInputElement>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);

  const {
    register,
    control,
    handleSubmit,
    setValue,
    formState: { errors, isValid, isDirty, touchedFields, isSubmitting },
  } = useForm<TripFormInput, unknown, TripInput>({
    resolver: zodResolver(tripSchema),
    mode: "onChange",
    defaultValues: initialValues,
  });

  const [departureValue, returnValue] = useWatch({ control, name: ["departureDate", "returnDate"] });
  const dateError = returnDateError(departureValue, returnValue);
  const accommodationType = useWatch({ control, name: "accommodationType" });

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  function onPhotoChange(file: File | undefined) {
    if (!file) return;
    const problem = photoFileError(file);
    setPhotoError(problem);
    if (problem) return; // keep the previously chosen photo
    setServerError(null);
    setPhoto(file);
    setPreview(URL.createObjectURL(file));
  }

  const invalid = (name: keyof TripFormInput) =>
    Boolean(errors[name]) && (showAll || Boolean(touchedFields[name]));
  const err = (name: keyof TripFormInput) => errors[name]?.message as string | undefined;

  // "Close": warn first if there is anything changed (spec: data for this trip will be lost).
  function requestClose() {
    if (isDirty || photo) setConfirmDiscard(true);
    else onClose();
  }
  useEffect(() => {
    onCloseRequestChange(requestClose);
    return () => onCloseRequestChange(null);
  });

  async function submit(values: TripInput) {
    setServerError(null);
    const error = await onSubmit(values, photo);
    if (error) setServerError(error);
    else onClose();
  }

  const canSubmit = isValid && !dateError && (!photoRequired || photo !== null) && (!requireChanges || isDirty || photo !== null);
  const shownPhoto = preview ?? currentPhotoUrl;

  const selectField = (
    name: "gender" | "transport",
    options: readonly { value: string; label: string }[],
  ) => {
    const items = options.map((o) => ({ value: o.value, label: enumLabel(tEnums, name, o.value) }));
    return (
      <Controller
        control={control}
        name={name}
        render={({ field }) => (
          <Select items={items} value={field.value || null} onValueChange={(v) => field.onChange(v ?? "")}>
            <SelectTrigger id={name} className="w-full" aria-invalid={invalid(name)} onBlur={field.onBlur} data-track={`trip-form-${name}`}>
              <SelectValue placeholder={t("choose")} />
            </SelectTrigger>
            <SelectContent>
              {items.map((o) => (
                <SelectItem key={o.value} value={o.value}>
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      />
    );
  };

  // A select with a "Not specified" item that stores "" (the item value is a sentinel, because Base UI treats "" as no selection).
  const optionalSelect = (
    name: "accommodationType" | "accommodationStars" | "accommodationRoomType",
    values: readonly string[],
    kind: "accommodationType" | "roomType" | null,
  ) => {
    const items = [
      { value: NOT_SPECIFIED, label: t("notSpecified") },
      ...values.map((v) => ({ value: v, label: kind ? enumLabel(tEnums, kind, v) : `${"★".repeat(Number(v))} · ${tAcc("starsValue", { count: Number(v) })}` })),
    ];
    return (
      <Controller
        control={control}
        name={name}
        render={({ field }) => (
          <Select
            items={items}
            value={String(field.value ?? "") || NOT_SPECIFIED}
            onValueChange={(v) => {
              const next = !v || v === NOT_SPECIFIED ? "" : v;
              field.onChange(next);
              if (name === "accommodationType" && next === "own") {
                // The other accommodation fields are hidden for "own": clear them so a hidden invalid value cannot block saving.
                setValue("accommodationStars", "", { shouldDirty: true, shouldValidate: true });
                setValue("accommodationRoomType", "", { shouldDirty: true, shouldValidate: true });
                setValue("accommodationFacilities", [], { shouldDirty: true, shouldValidate: true });
                setValue("accommodationLocation", "", { shouldDirty: true, shouldValidate: true });
                setValue("accommodationLink", "", { shouldDirty: true, shouldValidate: true });
              }
            }}
          >
            <SelectTrigger id={name} className="w-full" aria-invalid={invalid(name)} onBlur={field.onBlur} data-track={`trip-form-${name}`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {items.map((o) => (
                <SelectItem key={o.value} value={o.value}>
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      />
    );
  };

  return (
    <>
      <DialogHeader className="border-b px-6 pt-6 pb-4 sm:px-8">
        <DialogTitle className="text-2xl font-semibold tracking-tight">{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
      </DialogHeader>

      <form onSubmit={handleSubmit(submit)} className="flex min-h-0 flex-1 flex-col" noValidate>
        {/* Only this middle part scrolls, so the buttons below are always on screen. */}
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5 sm:px-8">
          <div className="grid gap-6 md:grid-cols-[14rem_minmax(0,1fr)]">
            <div className="space-y-2">
              <p className={`text-sm font-medium ${photoError || (showAll && photoRequired && !photo) ? "text-destructive" : ""}`}>
                {t("coverPhoto")}
              </p>
              <input
                ref={fileRef}
                type="file"
                accept="image/jpeg,image/png"
                className="hidden"
                onChange={(e) => {
                  onPhotoChange(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="group relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-[1.5rem] bg-muted text-muted-foreground ring-1 ring-border transition-shadow hover:ring-primary md:aspect-[4/5]"
                aria-label={shownPhoto ? t("replacePhoto") : t("choosePhoto")}
                data-track="trip-form-photo"
              >
                {shownPhoto ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={shownPhoto} alt={t("previewAlt")} className="size-full object-cover" />
                ) : (
                  <span className="flex flex-col items-center gap-2 px-4 text-center text-sm">
                    <ImagePlus className="size-7 text-primary" />
                    {t("photoHint")}
                  </span>
                )}
              </button>
              <Button type="button" variant="outline" className="w-full rounded-full" onClick={() => fileRef.current?.click()} data-track="trip-form-photo-button">
                <ImagePlus /> {shownPhoto ? t("replacePhoto") : t("choosePhoto")}
              </Button>
              {(photoError || (showAll && photoRequired && !photo)) && (
                <p className="text-xs text-destructive" role="alert">
                  {photoError ?? TRIP_PHOTO_REQUIRED}
                </p>
              )}
            </div>

            <div className="min-w-0 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label={t("town")} htmlFor="destinationCity" error={err("destinationCity")} invalid={invalid("destinationCity")}>
                <Input id="destinationCity" aria-invalid={invalid("destinationCity")} {...register("destinationCity")} />
              </FormField>
              <FormField label={t("country")} htmlFor="destinationCountry" error={err("destinationCountry")} invalid={invalid("destinationCountry")}>
                <Input id="destinationCountry" aria-invalid={invalid("destinationCountry")} {...register("destinationCountry")} />
              </FormField>
              <FormField label={t("departureDate")} htmlFor="departureDate" error={err("departureDate")} invalid={invalid("departureDate")}>
                <Input id="departureDate" type="date" aria-invalid={invalid("departureDate")} {...register("departureDate")} />
              </FormField>
              <FormField label={t("returnDate")} htmlFor="returnDate" error={dateError ?? err("returnDate")} invalid={Boolean(dateError) || invalid("returnDate")} hint={t("returnHint")}>
                <Input id="returnDate" type="date" aria-invalid={Boolean(dateError) || invalid("returnDate")} {...register("returnDate")} />
              </FormField>
              <FormField label={t("travelers")} htmlFor="maxTravelers" error={err("maxTravelers")} invalid={invalid("maxTravelers")}>
                <Input id="maxTravelers" type="number" inputMode="numeric" min={2} max={50} aria-invalid={invalid("maxTravelers")} {...register("maxTravelers")} />
              </FormField>
              <FormField label={t("gender")} htmlFor="gender" error={err("gender")} invalid={invalid("gender")}>
                {selectField("gender", GENDER_OPTIONS)}
              </FormField>
              <FormField label={t("budget")} htmlFor="budgetEstimate" error={err("budgetEstimate")} invalid={invalid("budgetEstimate")}>
                <div className="flex gap-2">
                  <Input id="budgetEstimate" type="number" inputMode="decimal" min={1} step="any" aria-invalid={invalid("budgetEstimate")} {...register("budgetEstimate")} />
                  <Controller
                    control={control}
                    name="currency"
                    render={({ field }) => (
                      <Select value={field.value} onValueChange={(v) => field.onChange(v ?? "EUR")}>
                        <SelectTrigger className="w-24" aria-label={t("currency")} data-track="trip-form-currency">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {CURRENCIES.map((c) => (
                            <SelectItem key={c} value={c}>
                              {c}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  />
                </div>
              </FormField>
              <FormField label={t("transport")} htmlFor="transport" error={err("transport")} invalid={invalid("transport")}>
                {selectField("transport", TRANSPORT_OPTIONS)}
              </FormField>
            </div>

            <FormField label={t("theme")} htmlFor="theme" error={err("theme")} invalid={invalid("theme")}>
              <Textarea id="theme" rows={3} placeholder={t("themePlaceholder")} aria-invalid={invalid("theme")} {...register("theme")} />
            </FormField>

            <fieldset className="space-y-4 border-t pt-4">
              <legend className="sr-only">{t("accommodation")}</legend>
              <p aria-hidden className="text-sm font-semibold">{t("accommodation")}</p>
              <FormField label={t("accommodationType")} htmlFor="accommodationType" error={err("accommodationType")} invalid={invalid("accommodationType")}>
                {optionalSelect("accommodationType", ACCOMMODATION_TYPES, "accommodationType")}
              </FormField>
              {accommodationType !== "own" && (
                <>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <FormField label={t("stars")} htmlFor="accommodationStars" error={err("accommodationStars")} invalid={invalid("accommodationStars")}>
                      {optionalSelect("accommodationStars", STAR_VALUES, null)}
                    </FormField>
                    <FormField label={t("roomType")} htmlFor="accommodationRoomType" error={err("accommodationRoomType")} invalid={invalid("accommodationRoomType")}>
                      {optionalSelect("accommodationRoomType", ROOM_TYPES, "roomType")}
                    </FormField>
                  </div>
                  <div role="group" aria-labelledby="accommodation-facilities-label" className="space-y-2">
                    <p id="accommodation-facilities-label" className="text-sm font-medium">{t("facilities")}</p>
                    <Controller
                      control={control}
                      name="accommodationFacilities"
                      render={({ field }) => {
                        const chosen = field.value ?? [];
                        return (
                          <div className="flex flex-wrap gap-2">
                            {ACCOMMODATION_FACILITIES.map((facility) => {
                              const selected = chosen.includes(facility);
                              return (
                                <button
                                  key={facility}
                                  type="button"
                                  aria-pressed={selected}
                                  data-track={`trip-form-facility-${facility}`}
                                  onClick={() => field.onChange(ACCOMMODATION_FACILITIES.filter((f) => (f === facility ? !selected : chosen.includes(f))))}
                                  className={cn(
                                    "rounded-full border px-3.5 py-1.5 text-sm transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                                    selected ? "border-primary bg-primary text-primary-foreground" : "bg-transparent hover:bg-muted",
                                  )}
                                >
                                  {enumLabel(tEnums, "facility", facility)}
                                </button>
                              );
                            })}
                          </div>
                        );
                      }}
                    />
                  </div>
                  <FormField label={t("location")} htmlFor="accommodationLocation" error={err("accommodationLocation")} invalid={invalid("accommodationLocation")}>
                    <Input id="accommodationLocation" maxLength={ACCOMMODATION_LOCATION_MAX} data-track="trip-form-accommodationLocation" aria-invalid={invalid("accommodationLocation")} {...register("accommodationLocation")} />
                  </FormField>
                  <FormField label={t("link")} htmlFor="accommodationLink" error={err("accommodationLink")} invalid={invalid("accommodationLink")} hint={t("linkHint")}>
                    <Input id="accommodationLink" type="url" inputMode="url" maxLength={ACCOMMODATION_LINK_MAX} placeholder="https://" data-track="trip-form-accommodationLink" aria-invalid={invalid("accommodationLink")} {...register("accommodationLink")} />
                  </FormField>
                </>
              )}
            </fieldset>

            </div>
          </div>
        </div>

        <div className="space-y-3 border-t bg-popover px-6 py-4 sm:px-8">
          {serverError && (
            <p className="rounded-xl bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">
              {serverError}
            </p>
          )}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" className="h-11 px-6" onClick={requestClose} data-track="trip-form-close">
              {t("close")}
            </Button>
            {/* A disabled button swallows clicks, so the wrapper reveals which fields are still missing. */}
            <span onClick={() => !canSubmit && setShowAll(true)}>
              <Button
                type="submit"
                className="h-11 w-full px-7 sm:w-auto"
                disabled={!canSubmit || isSubmitting}
                style={canSubmit ? undefined : { pointerEvents: "none" }}
                data-track="trip-form-submit"
              >
                {isSubmitting ? pendingLabel : submitLabel}
              </Button>
            </span>
          </div>
        </div>
      </form>

      <AlertDialog open={confirmDiscard} onOpenChange={setConfirmDiscard}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <div className="mx-auto mb-2 flex size-12 items-center justify-center rounded-full bg-amber-100 text-amber-600">
              <TriangleAlert className="size-6" />
            </div>
            <AlertDialogTitle>{discard.title}</AlertDialogTitle>
            <AlertDialogDescription>{discard.description}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-track="trip-form-discard-keep">{discard.keepLabel}</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={onClose} data-track="trip-form-discard-confirm">
              {discard.discardLabel}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
