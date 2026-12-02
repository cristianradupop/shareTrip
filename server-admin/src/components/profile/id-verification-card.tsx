"use client";

import { FileCheck2, Trash2, Upload } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { INTL_LOCALE, type Locale } from "@/i18n/config";
import { formatDay } from "@/lib/format";
import { useRef, useState } from "react";
import { toast } from "sonner";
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
import { VerifiedBadge } from "@/components/verified-badge";
import { clientFetch } from "@/lib/client-api";
import { downscaleImage } from "@/lib/image-downscale";
import type { IdVerificationView } from "server-app/shared";

/** A local problem is a key of `profile.idVerification`; a server problem is its raw text. */
type IdError = { code: "errorType" | "errorRead" } | { text: string };

export function IdVerificationCard({ verification }: { verification: IdVerificationView | null }) {
  const t = useTranslations("profile.idVerification");
  const locale = useLocale() as Locale;
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<IdError | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [seen, setSeen] = useState(verification);

  // A changed verification (replace, remove, rename) makes the old message and image stale.
  if (seen !== verification) {
    setSeen(verification);
    setError(null);
    setImageUrl(null);
  }

  async function upload(file: File | undefined) {
    if (!file) return;
    setError(null);
    setImageUrl(null);
    if (!["image/jpeg", "image/png"].includes(file.type)) {
      setError({ code: "errorType" });
      return;
    }
    setBusy(true);
    try {
      let small: File;
      try {
        small = await downscaleImage(file);
      } catch {
        setError({ code: "errorRead" });
        return;
      }
      const form = new FormData();
      form.set("document", small);
      const result = await clientFetch("/api/profile/verification", { form });
      if (!result.ok) {
        setError({ text: result.error });
        return;
      }
      toast.success(t("verified"));
      router.refresh();
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function view() {
    setError(null);
    setBusy(true);
    const result = await clientFetch<{ url: string }>("/api/profile/verification/image");
    setBusy(false);
    if (!result.ok) {
      setError({ text: result.error });
      return;
    }
    setImageUrl(result.url);
  }

  async function remove() {
    setError(null);
    setBusy(true);
    const result = await clientFetch("/api/profile/verification", { method: "DELETE" });
    setBusy(false);
    if (!result.ok) {
      setError({ text: result.error });
      return;
    }
    setImageUrl(null);
    toast.success(t("removed"));
    router.refresh();
  }

  const expired = verification ? !verification.verified : false;

  return (
    <section className="max-w-3xl space-y-4 rounded-2xl border bg-card p-6 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">{t("title")}</h2>
        <VerifiedBadge verified={Boolean(verification?.verified)} />
      </div>
      {verification ? (
        <p className="text-sm text-muted-foreground">
          {t(expired ? "statusExpired" : "statusValid", {
            doc: t(`docType.${verification.docType}`),
            country: verification.issuingCountry,
            date: formatDay(verification.expiresOn, INTL_LOCALE[locale]),
          })}
          {expired ? ` ${t("expiredHint")}` : ""}
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">{t("intro")}</p>
      )}

      <input ref={fileRef} type="file" accept="image/jpeg,image/png" className="hidden" onChange={(e) => void upload(e.target.files?.[0])} />
      <div className="flex flex-wrap gap-3">
        <Button type="button" variant="outline" disabled={busy} data-track="profile-id-upload" onClick={() => fileRef.current?.click()}>
          <Upload /> {verification ? t("replace") : t("upload")}
        </Button>
        {verification && (
          <>
            <Button type="button" variant="outline" disabled={busy} data-track="profile-id-view" onClick={() => void view()}>
              <FileCheck2 /> {t("view")}
            </Button>
            <Button type="button" variant="outline" disabled={busy} data-track="profile-id-remove" onClick={() => setConfirmRemove(true)}>
              <Trash2 /> {t("remove")}
            </Button>
          </>
        )}
      </div>
      {busy && <p className="text-sm text-muted-foreground" role="status">{t("working")}</p>}
      {error && (
        <p className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive" role="alert">
          {"code" in error ? t(error.code) : error.text}
        </p>
      )}
      {imageUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={imageUrl} alt={t("imageAlt")} referrerPolicy="no-referrer" className="max-h-96 rounded-xl border object-contain" />
      )}

      <AlertDialog open={confirmRemove} onOpenChange={setConfirmRemove}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("removeTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("removeBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-track="profile-id-remove-cancel">{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              data-track="profile-id-remove-confirm"
              onClick={() => {
                setConfirmRemove(false);
                void remove();
              }}
            >
              {t("removeConfirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
