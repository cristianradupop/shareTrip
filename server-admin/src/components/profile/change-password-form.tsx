"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { FormField } from "@/components/form-field";
import { PasswordInput } from "@/components/password-input";
import { Button } from "@/components/ui/button";
import { clientFetch } from "@/lib/client-api";
import { PASSWORDS_DIFFER, changePasswordSchema, type ChangePasswordInput } from "server-app/shared";

/** Settings card body: a "Change password" button that reveals the password fields. */
export function ChangePasswordForm() {
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        Change password
      </Button>
    );
  }
  // Remounting the fields on every open starts them empty.
  return <PasswordFields onClose={() => setOpen(false)} />;
}

function PasswordFields({ onClose }: { onClose: () => void }) {
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    control,
    formState: { errors, isSubmitting, isValid },
  } = useForm<ChangePasswordInput>({
    resolver: zodResolver(changePasswordSchema),
    mode: "onChange",
    defaultValues: { currentPassword: "", newPassword: "", confirmPassword: "" },
  });

  // The schema-level refine only runs once the other fields are valid, so the mismatch is checked here too.
  const [newPassword, confirmPassword] = useWatch({ control, name: ["newPassword", "confirmPassword"] });
  const mismatch = newPassword !== "" && confirmPassword !== "" && newPassword !== confirmPassword;
  const confirmError = errors.confirmPassword?.message ?? (mismatch ? PASSWORDS_DIFFER : undefined);

  async function onSubmit(values: ChangePasswordInput) {
    setServerError(null);
    const result = await clientFetch("/api/profile/password", { method: "POST", json: values });
    if (!result.ok) {
      setServerError(result.error);
      return;
    }
    reset();
    toast.success("Password changed. Other sessions were signed out.");
    onClose();
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
      <FormField label="Current password" htmlFor="currentPassword" error={errors.currentPassword?.message} invalid={Boolean(errors.currentPassword)}>
        <PasswordInput id="currentPassword" autoComplete="current-password" aria-invalid={Boolean(errors.currentPassword)} {...register("currentPassword")} />
      </FormField>
      <FormField label="New password" htmlFor="newPassword" error={errors.newPassword?.message} invalid={Boolean(errors.newPassword)}>
        <PasswordInput id="newPassword" autoComplete="new-password" aria-invalid={Boolean(errors.newPassword)} {...register("newPassword")} />
      </FormField>
      <FormField label="Confirm new password" htmlFor="confirmPassword" error={confirmError} invalid={Boolean(confirmError)}>
        <PasswordInput id="confirmPassword" autoComplete="new-password" aria-invalid={Boolean(confirmError)} {...register("confirmPassword")} />
      </FormField>
      {serverError && <p className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive" role="alert">{serverError}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={!isValid || mismatch || isSubmitting}>
          {isSubmitting ? "Saving…" : "Save password"}
        </Button>
        <Button type="button" variant="outline" onClick={onClose} disabled={isSubmitting}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
