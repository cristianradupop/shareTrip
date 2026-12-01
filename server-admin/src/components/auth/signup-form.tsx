"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { CheckCircle2, FileText, ImagePlus, X } from "lucide-react";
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
import { ACCOUNT_GENDER_OPTIONS, ID_CHECK_MESSAGES, type IdCheckCode, PASSWORDS_DIFFER, PHOTO_MAX_BYTES, signUpFormSchema, type SignUpFormInput } from "server-app/shared";
import { clientFetch } from "@/lib/client-api";

const FIELDS: { name: keyof SignUpFormInput; label: string; type?: string; autoComplete?: string }[] = [
  { name: "username", label: "Username", autoComplete: "username" },
  { name: "password", label: "Password", type: "password", autoComplete: "new-password" },
  { name: "confirmPassword", label: "Confirm password", type: "password", autoComplete: "new-password" },
  { name: "firstName", label: "First name", autoComplete: "given-name" },
  { name: "lastName", label: "Last name", autoComplete: "family-name" },
  { name: "email", label: "Email address", type: "email", autoComplete: "email" },
  { name: "phone", label: "Phone number", type: "tel", autoComplete: "tel" },
  { name: "birthDate", label: "Birth date", type: "date", autoComplete: "bday" },
  { name: "address", label: "Home address", autoComplete: "street-address" },
];

export function SignUpForm({ next }: { next?: string }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false); // highlight every invalid field (after a click on the disabled button)
  const [serverError, setServerError] = useState<string | null>(null);
  const [created, setCreated] = useState(false);
  const [idNotice, setIdNotice] = useState<string | null>(null);
  const idRef = useRef<HTMLInputElement>(null);
  const [idDoc, setIdDoc] = useState<File | null>(null);
  const [idError, setIdError] = useState<string | null>(null);

  const {
    register,
    control,
    handleSubmit,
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
    errors[name]?.message ?? (name === "confirmPassword" && mismatch ? PASSWORDS_DIFFER : undefined);

  const canSubmit = isValid && !mismatch && photo !== null && !photoError;
  const showInvalid = (name: keyof SignUpFormInput) => Boolean(fieldError(name)) && (showAll || Boolean(touchedFields[name]));

  function onPhotoChange(file: File | undefined) {
    if (!file) return;
    if (!["image/jpeg", "image/png"].includes(file.type)) {
      setPhoto(null); setPreview(null); setPhotoError("Photo must be a JPG or PNG image");
      return;
    }
    if (file.size > PHOTO_MAX_BYTES) {
      setPhoto(null); setPreview(null); setPhotoError("Photo must be 2 MB or smaller");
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
      setIdDoc(null); setIdError("The document must be a JPG or PNG image");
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
        setIdError("We could not read this image. Try another file or continue without it");
        return;
      }
    }
    const result = await clientFetch<{ idError?: IdCheckCode }>("/api/signup", { form: data });
    if (!result.ok) {
      setServerError(result.error);
      return;
    }
    if (result.idError && result.idError in ID_CHECK_MESSAGES) setIdNotice(ID_CHECK_MESSAGES[result.idError]);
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
        <p className="text-xl font-semibold">Your account has been successfully created</p>
        {idNotice ? (
          <>
            <p className="max-w-md text-sm text-destructive">{idNotice}</p>
            <p className="max-w-md text-sm text-muted-foreground">
              Your account was created without identity verification. You can upload another document later from Edit profile.
            </p>
            <Button type="button" onClick={goNext}>Continue</Button>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">Taking you to the home page…</p>
        )}
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
      <p className="text-center text-sm font-medium text-destructive">
        {canSubmit ? "" : "Please fill in all the fields"}
      </p>

      <div className="grid gap-4 sm:grid-cols-2">
        {FIELDS.map((f) => {
          const invalid = showInvalid(f.name);
          const wide = f.name === "address" || f.name === "email";
          return (
            <FormField
              key={f.name}
              label={f.label}
              htmlFor={f.name}
              error={fieldError(f.name)}
              invalid={invalid}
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
                  placeholder={f.name === "phone" ? "+40712345678" : undefined}
                  autoComplete={f.autoComplete}
                  aria-invalid={invalid}
                  {...register(f.name)}
                />
              )}
            </FormField>
          );
        })}
        <FormField label="Gender" htmlFor="gender" error={errors.gender?.message} invalid={showInvalid("gender")}>
          <Controller
            control={control}
            name="gender"
            render={({ field: f }) => (
              <Select
                items={ACCOUNT_GENDER_OPTIONS}
                value={f.value ?? null}
                onValueChange={(v) => f.onChange(v ?? undefined)}
                onOpenChange={(open) => !open && f.onBlur()}
              >
                <SelectTrigger id="gender" className="w-full" aria-invalid={showInvalid("gender")}>
                  <SelectValue placeholder="Choose your gender" />
                </SelectTrigger>
                <SelectContent>
                  {ACCOUNT_GENDER_OPTIONS.map((g) => (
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
          Upload your photo here
        </p>
        <div className="flex items-center gap-3">
          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png"
            className="hidden"
            onChange={(e) => onPhotoChange(e.target.files?.[0])}
          />
          <Button type="button" variant="outline" onClick={() => fileRef.current?.click()}>
            <ImagePlus /> {photo ? "Change photo" : "Choose photo"}
          </Button>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {preview && <img src={preview} alt="Your photo" className="size-12 rounded-full object-cover" />}
          {photo && !photoError && <span className="text-xs text-emerald-600">Photo successfully uploaded</span>}
        </div>
        {(photoError || (showAll && !photo)) && (
          <p className="text-xs text-destructive" role="alert">
            {photoError ?? "Upload at least one photo (JPG or PNG, max 2 MB)"}
          </p>
        )}
      </div>

      <div className="space-y-1.5">
        <p className="text-sm font-medium">ID card or passport (optional)</p>
        <div className="flex flex-wrap items-center gap-3">
          <input
            ref={idRef}
            type="file"
            accept="image/jpeg,image/png"
            className="hidden"
            onChange={(e) => onIdChange(e.target.files?.[0])}
          />
          <Button type="button" variant="outline" onClick={() => idRef.current?.click()}>
            <FileText /> {idDoc ? "Change document" : "Choose document"}
          </Button>
          {idDoc && (
            <>
              <span className="max-w-48 truncate text-xs text-muted-foreground">{idDoc.name}</span>
              <Button type="button" variant="ghost" size="sm" onClick={clearId}>
                <X /> Remove
              </Button>
            </>
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          JPG or PNG. Used only to verify your identity. Only you can see it. Add it to get the Verified user badge.
        </p>
        {idError && <p className="text-xs text-destructive" role="alert">{idError}</p>}
      </div>

      {serverError && (
        <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">
          {serverError}
        </p>
      )}

      {/* A disabled button swallows clicks, so the wrapper reveals what is still missing. */}
      <span className="block" onClick={() => !canSubmit && setShowAll(true)}>
        <Button type="submit" size="lg" className="h-12 w-full text-base" disabled={!canSubmit || isSubmitting} style={canSubmit ? undefined : { pointerEvents: "none" }}>
          {isSubmitting ? "Creating account…" : "Create account"}
        </Button>
      </span>

      <p className="text-center text-sm text-muted-foreground">
        Already registered?{" "}
        <Link href="/login" className="font-medium text-primary hover:underline">
          Log in here
        </Link>
      </p>
    </form>
  );
}
