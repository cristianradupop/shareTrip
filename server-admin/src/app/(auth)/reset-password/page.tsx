import type { Metadata } from "next";
import { InvalidResetLink } from "@/components/auth/invalid-reset-link";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";
import { apiFetch } from "@/lib/api";
import { resetTokenSchema } from "server-app/shared";

// The token is in the URL: never send it on as a Referer header.
export const metadata: Metadata = { title: "Reset password", referrer: "no-referrer" };

async function isTokenValid(token: string): Promise<boolean> {
  try {
    const res = await apiFetch("/api/password/check", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token }),
    });
    if (!res.ok) return false;
    return ((await res.json()) as { valid?: boolean }).valid === true;
  } catch {
    return false;
  }
}

export default async function ResetPasswordPage({ searchParams }: PageProps<"/reset-password">) {
  const { token } = await searchParams;
  // A missing or malformed token is invalid without asking the API.
  const parsed = resetTokenSchema.safeParse(token);
  const valid = parsed.success && (await isTokenValid(parsed.data));

  return (
    <>
      <h1 className="mb-2 text-4xl font-semibold tracking-tight">Choose a new password</h1>
      <p className="mb-8 text-muted-foreground">You will be signed out everywhere and asked to log in again.</p>
      {valid && parsed.success ? <ResetPasswordForm token={parsed.data} /> : <InvalidResetLink />}
    </>
  );
}
