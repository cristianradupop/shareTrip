"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { FormField } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { clientFetch } from "@/lib/client-api";
import { useValidationMessage } from "@/i18n/validation";
import { forgotPasswordSchema, type ForgotPasswordInput } from "server-app/shared";

export function ForgotPasswordForm() {
  const t = useTranslations("auth.forgot");
  const tv = useTranslations("validation");
  const vm = useValidationMessage();
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordInput>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: "" },
  });

  async function onSubmit(values: ForgotPasswordInput) {
    setError(null);
    const result = await clientFetch("/api/password/forgot", { method: "POST", json: values });
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setSent(true);
  }

  if (sent) {
    return (
      <div className="space-y-4">
        <p className="rounded-xl bg-muted px-4 py-3 text-sm" role="status">
          {tv("resetRequestSent")}
        </p>
        <Link href="/login" data-track="forgot-back-to-login" className="block text-center text-sm font-medium text-primary hover:underline">
          {t("back")}
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
      <FormField label={t("email")} htmlFor="email" error={vm(errors.email?.message)} invalid={Boolean(errors.email)}>
        <Input id="email" type="email" autoComplete="email" aria-invalid={Boolean(errors.email)} {...register("email")} />
      </FormField>

      {error && (
        <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">
          {error}
        </p>
      )}

      <Button type="submit" size="lg" className="h-12 w-full text-base" disabled={isSubmitting} data-track="forgot-submit">
        {isSubmitting ? t("sending") : t("submit")}
      </Button>

      <p className="text-center text-sm text-muted-foreground">
        <Link href="/login" data-track="forgot-back-to-login" className="font-medium text-primary hover:underline">
          {t("back")}
        </Link>
      </p>
    </form>
  );
}
