"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { InvalidResetLink } from "@/components/auth/invalid-reset-link";
import { FormField } from "@/components/form-field";
import { PasswordInput } from "@/components/password-input";
import { Button } from "@/components/ui/button";
import { clientFetch } from "@/lib/client-api";
import { useValidationMessage } from "@/i18n/validation";
import { PASSWORDS_DIFFER, RESET_LINK_INVALID, resetPasswordFormSchema, type ResetPasswordFormInput } from "server-app/shared";

export function ResetPasswordForm({ token }: { token: string }) {
  const t = useTranslations("auth.reset");
  const vm = useValidationMessage();
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);
  const {
    register,
    handleSubmit,
    control,
    formState: { errors, isSubmitting, isValid },
  } = useForm<ResetPasswordFormInput>({
    resolver: zodResolver(resetPasswordFormSchema),
    mode: "onChange",
    defaultValues: { newPassword: "", confirmPassword: "" },
  });

  // The schema-level refine only runs once the other fields are valid, so the mismatch is checked here too.
  const [newPassword, confirmPassword] = useWatch({ control, name: ["newPassword", "confirmPassword"] });
  const mismatch = newPassword !== "" && confirmPassword !== "" && newPassword !== confirmPassword;
  const confirmError = vm(errors.confirmPassword?.message ?? (mismatch ? PASSWORDS_DIFFER : undefined));

  async function onSubmit(values: ResetPasswordFormInput) {
    setServerError(null);
    const result = await clientFetch("/api/password/reset", { method: "POST", json: { token, ...values } });
    if (!result.ok) {
      if (result.error === RESET_LINK_INVALID) setInvalid(true);
      else setServerError(result.error);
      return;
    }
    router.replace("/login?reset=1");
  }

  if (invalid) return <InvalidResetLink />;

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
      <FormField label={t("newPassword")} htmlFor="newPassword" error={vm(errors.newPassword?.message)} invalid={Boolean(errors.newPassword)}>
        <PasswordInput id="newPassword" autoComplete="new-password" aria-invalid={Boolean(errors.newPassword)} {...register("newPassword")} />
      </FormField>
      <FormField label={t("confirmPassword")} htmlFor="confirmPassword" error={confirmError} invalid={Boolean(confirmError)}>
        <PasswordInput id="confirmPassword" autoComplete="new-password" aria-invalid={Boolean(confirmError)} {...register("confirmPassword")} />
      </FormField>

      {serverError && (
        <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">
          {serverError}
        </p>
      )}

      <Button type="submit" size="lg" className="h-12 w-full text-base" disabled={!isValid || mismatch || isSubmitting} data-track="reset-submit">
        {isSubmitting ? t("saving") : t("submit")}
      </Button>
    </form>
  );
}
