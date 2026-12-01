import type { Metadata } from "next";
import { ChangePasswordForm } from "@/components/profile/change-password-form";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Settings" };

export default async function JoinerSettingsPage() {
  await requireUser();

  return (
    <div className="space-y-6">
      <header>
        <p className="text-sm font-medium text-primary">Your account</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight sm:text-4xl">Settings</h1>
      </header>
      <section className="max-w-md space-y-4 rounded-2xl border bg-card p-5">
        <div>
          <h2 className="font-medium">Change password</h2>
          <p className="text-sm text-muted-foreground">Other devices will be signed out.</p>
        </div>
        <ChangePasswordForm />
      </section>
    </div>
  );
}
