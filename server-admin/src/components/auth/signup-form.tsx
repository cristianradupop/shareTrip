"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { CheckCircle2, FileText, ImagePlus, X } from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { FormField } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/password-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { trackInteraction } from "@/lib/analytics";
import { downscaleImage } from "@/lib/image-downscale";
import { safeNext } from "@/lib/safe-next";
import { ACCOUNT_GENDER_OPTIONS, birthDateBounds, type IdCheckCode, PASSWORDS_DIFFER, PHOTO_MAX_BYTES, signUpFormSchema, type SignUpFormInput } from "server-app/shared";
import { clientFetch } from "@/lib/client-api";
import { useValidationMessage } from "@/i18n/validation";

// `label` is a key of the `auth.signup` namespace.
const FIELDS: { name: keyof SignUpFormInput; label: string; type?: string; autoComplete?: string }[] = [
  { name: "username", label: "username", autoComplete: "username" },
  { name: "password", label: "password", type: "password", autoComplete: "new-password" },
  { name: "confirmPassword", label: "confirmPassword", type: "password", autoComplete: "new-password" },
  { name: "firstName", label: "firstName", autoComplete: "given-name" },
  { name: "lastName", label: "lastName", autoComplete: "family-name" },
  { name: "email", label: "email", type: "email", autoComplete: "email" },
  { name: "phone", label: "phone", type: "tel", autoComplete: "tel" },
  { name: "birthDate", label: "birthDate", type: "date", autoComplete: "bday" },
  { name: "address", label: "address", autoComplete: "street-address" },
];

export function SignUpForm({ next }: { next?: string }) {
  const t = useTranslations("auth.signup");
  const tId = useTranslations("auth.idCheck");
  const tEnum = useTranslations("enums.accountGender");
  const vm = useValidationMessage();
  const genderItems = ACCOUNT_GENDER_OPTIONS.map((g) => ({ value: g.value, label: tEnum(g.value) }));
  const [birthBounds] = useState(() => birthDateBounds());
  const fileRef = useRef<HTMLInputElement>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<"photoType" | "photoSize" | null>(null);
  const [showAll, setShowAll] = useState(false); // highlight every invalid field (after a click on the disabled button)
  const [serverError, setServerError] = useState<string | null>(null);
  const [created, setCreated] = useState(false);
  const [idNotice, setIdNotice] = useState<IdCheckCode | null>(null);
  const idRef = useRef<HTMLInputElement>(null);
  const [idDoc, setIdDoc] = useState<File | null>(null);
  const [idError, setIdError] = useState<"idType" | "idRead" | null>(null);

  const {
    register,
    control,
    handleSubmit,
    trigger,
    formState: { errors, isValid, touchedFields, isSubmitting },
  } = useForm<SignUpFormInput>({
    resolver: zodResolver(signUpFormSchema),
    mode: "onChange",
    defaultValues: { username: "", password: "", confirmPassword: "", firstName: "", lastName: "", email: "", phone: "", address: "", birthDate: "" },
  });

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  // The schema-level refine only runs once every other field is valid, so the mismatch is checked here too.
  const [password, confirmPassword] = useWatch({ control, name: ["password", "confirmPassword"] });
  const mismatch = password !== "" && confirmPassword !== "" && password !== confirmPassword;
  const fieldError = (name: keyof SignUpFormInput) =>
    vm(errors[name]?.message ?? (name === "confirmPassword" && mismatch ? PASSWORDS_DIFFER : undefined));

  const canSubmit = isValid && !mismatch && photo !== null && !photoError;
  const showInvalid = (name: keyof SignUpFormInput) => Boolean(fieldError(name)) && (showAll || Boolean(touchedFields[name]));

  function onPhotoChange(file: File | undefined) {
    if (!file) return;
    if (!["image/jpeg", "image/png"].includes(file.type)) {
      setPhoto(null); setPreview(null); setPhotoError("photoType");
      return;
    }
    if (file.size > PHOTO_MAX_BYTES) {
      setPhoto(null); setPreview(null); setPhotoError("photoSize");
      return;
    }
    setPhotoError(null);
    setPhoto(file);
    setPreview(URL.createObjectURL(file));
  }

  function onIdChange(file: File | undefined) {
    if (!file) return;
    setServerError(null);
    if (!["image/jpeg", "image/png"].includes(file.type)) {
      setIdDoc(null); setIdError("idType");
      return;
    }
    setIdError(null);
    setIdDoc(file);
  }

  function clearId() {
    setIdDoc(null);
    setIdError(null);
    if (idRef.current) idRef.current.value = "";
  }

  async function onSubmit(values: SignUpFormInput) {
    if (!photo) return;
    setServerError(null);
    const data = new FormData();
    Object.entries(values).forEach(([k, v]) => k !== "confirmPassword" && data.append(k, v));
    data.append("photo", photo);
    if (idDoc) {
      try {
        data.append("document", await downscaleImage(idDoc));
      } catch {
        setIdError("idRead");
        return;
      }
    }
    const result = await clientFetch<{ idError?: IdCheckCode }>("/api/signup", { form: data });
    if (!result.ok) {
      setServerError(result.error);
      return;
    }
    if (result.idError && tId.has(result.idError)) setIdNotice(result.idError);
    // Do not refresh here: /signup redirects logged-in users, which would hide the success message.
    trackInteraction("signup");
    setCreated(true);
    // With a document problem the user leaves with the Continue button, after reading the message.
    if (!result.idError) setTimeout(goNext, 2200);
  }

  function goNext() {
    // Full page load, as in the login form (push + refresh raced with the /signup redirect).
    window.location.assign(safeNext(next) ?? "/");
  }

  if (created) {
    return (
      <div className="flex flex-col items-center gap-3 py-10 text-center" role="status">
        <CheckCircle2 className="size-14 text-emerald-500" />
        <p className="text-xl font-semibold">{t("successTitle")}</p>
        {idNotice ? (
          <>
            <p className="max-w-md text-sm text-destructive">{tId(idNotice)}</p>
            <p className="max-w-md text-sm text-muted-foreground">{t("idNotVerified")}</p>
            <Button type="button" onClick={goNext} data-track="signup-continue">{t("continue")}</Button>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">{t("redirecting")}</p>
        )}
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
      <p className="text-xs text-muted-foreground">
        <span aria-hidden className="text-destructive">*</span> {t("requiredNote")}
      </p>

      <div className="grid gap-4 sm:grid-cols-2">
        {FIELDS.map((f) => {
          const invalid = showInvalid(f.name);
          const wide = f.name === "address" || f.name === "email";
          return (
            <FormField
              key={f.name}
              label={t(f.label)}
              htmlFor={f.name}
              error={fieldError(f.name)}
              invalid={invalid}
              required
              hint={f.name === "birthDate" ? t("birthDateHint") : undefined}
              className={wide ? "sm:col-span-2" : undefined}
            >
              {f.type === "password" ? (
                <PasswordInput
                  id={f.name}
                  autoComplete={f.autoComplete}
                  aria-invalid={invalid}
                  {...register(f.name, f.name === "password" ? { deps: ["confirmPassword"] } : undefined)}
                />
              ) : (
                <Input
                  id={f.name}
                  type={f.type ?? "text"}
                  placeholder={f.name === "phone" ? t("phonePlaceholder") : undefined}
                  autoComplete={f.autoComplete}
                  min={f.name === "birthDate" ? birthBounds.min : undefined}
                  max={f.name === "birthDate" ? birthBounds.max : undefined}
                  aria-invalid={invalid}
                  {...register(f.name)}
                />
              )}
            </FormField>
          );
        })}
        <FormField label={t("gender")} htmlFor="gender" error={vm(errors.gender?.message)} invalid={showInvalid("gender")} required>
          <Controller
            control={control}
            name="gender"
            render={({ field: f }) => (
              <Select
                items={genderItems}
                value={f.value ?? null}
                onValueChange={(v) => f.onChange(v ?? undefined)}
                onOpenChange={(open) => !open && f.onBlur()}
              >
                <SelectTrigger id="gender" className="w-full" data-track="signup-gender" aria-invalid={showInvalid("gender")}>
                  <SelectValue placeholder={t("genderPlaceholder")} />
                </SelectTrigger>
                <SelectContent>
                  {genderItems.map((g) => (
                    <SelectItem key={g.value} value={g.value}>
                      {g.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
        </FormField>
      </div>

      <div className="space-y-1.5">
        <p className={`text-sm font-medium ${photoError || (showAll && !photo) ? "text-destructive" : ""}`}>
          {t("photoLabel")}
          <span aria-hidden className="ml-1 text-destructive">*</span>
        </p>
        <div className="flex items-center gap-3">
          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png"
            className="hidden"
            onChange={(e) => onPhotoChange(e.target.files?.[0])}
          />
          <Button type="button" variant="outline" onClick={() => fileRef.current?.click()} data-track="signup-photo-choose">
            <ImagePlus /> {photo ? t("photoChange") : t("photoChoose")}
          </Button>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {preview && <img src={preview} alt={t("photoAlt")} className="size-12 rounded-full object-cover" />}
          {photo && !photoError && <span className="text-xs text-emerald-600">{t("photoUploaded")}</span>}
        </div>
        {(photoError || (showAll && !photo)) && (
          <p className="text-xs text-destructive" role="alert">
            {photoError ? t(photoError) : t("photoRequired")}
          </p>
        )}
      </div>

      <div className="space-y-1.5">
        <p className="text-sm font-medium">{t("idLabel")}</p>
        <div className="flex flex-wrap items-center gap-3">
          <input
            ref={idRef}
            type="file"
            accept="image/jpeg,image/png"
            className="hidden"
            onChange={(e) => onIdChange(e.target.files?.[0])}
          />
          <Button type="button" variant="outline" onClick={() => idRef.current?.click()} data-track="signup-document-choose">
            <FileText /> {idDoc ? t("idChange") : t("idChoose")}
          </Button>
          {idDoc && (
            <>
              <span className="max-w-48 truncate text-xs text-muted-foreground">{idDoc.name}</span>
              <Button type="button" variant="ghost" size="sm" onClick={clearId} data-track="signup-document-remove">
                <X /> {t("idRemove")}
              </Button>
            </>
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          {t.rich("idHint", {
            // New tab, so the half-filled form is not lost.
            privacy: (chunks) => (
              <a href="/privacy" target="_blank" rel="noopener noreferrer" data-track="signup-id-privacy" className="font-medium text-primary underline-offset-4 hover:underline">
                {chunks}
              </a>
            ),
          })}
        </p>
        {idError && <p className="text-xs text-destructive" role="alert">{t(idError)}</p>}
      </div>

      {serverError && (
        <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">
          {vm(serverError)}
        </p>
      )}

      {/* Only after a click on the disabled button, next to it: before that the form is simply unfinished. */}
      {showAll && !canSubmit && (
        <p className="text-center text-sm font-medium text-destructive" role="alert">
          {t("fillAll")}
        </p>
      )}

      {/* A disabled button swallows clicks, so the wrapper reveals what is still missing. */}
      <span
        className="block"
        onClick={() => {
          if (canSubmit) return;
          setShowAll(true);
          void trigger(); // untouched empty fields have no error yet: validate them all so each one turns red
        }}
      >
        <Button type="submit" size="lg" className="h-12 w-full text-base" disabled={!canSubmit || isSubmitting} style={canSubmit ? undefined : { pointerEvents: "none" }} data-track="signup-submit">
          {isSubmitting ? t("submitting") : t("submit")}
        </Button>
      </span>

      <p className="text-center text-sm text-muted-foreground">
        {t("haveAccount")}{" "}
        <Link href="/login" data-track="signup-login-link" className="font-medium text-primary hover:underline">
          {t("logIn")}
        </Link>
      </p>
    </form>
  );
}
