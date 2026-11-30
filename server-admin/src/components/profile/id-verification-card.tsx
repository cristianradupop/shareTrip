"use client";

import { FileCheck2, Trash2, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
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

const DOC_LABEL = { id_card: "ID card", passport: "Passport" } as const;

export function IdVerificationCard({ verification }: { verification: IdVerificationView | null }) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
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
      setError("The document must be a JPG or PNG image");
      return;
    }
    setBusy(true);
    try {
      let small: File;
      try {
        small = await downscaleImage(file);
      } catch {
        setError("We could not read this image. Try another file");
        return;
      }
      const form = new FormData();
      form.set("document", small);
      const result = await clientFetch("/api/profile/verification", { form });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast.success("Document verified");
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
      setError(result.error);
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
      setError(result.error);
      return;
    }
    setImageUrl(null);
    toast.success("Document removed");
    router.refresh();
  }

  const expired = verification ? !verification.verified : false;

  return (
    <section className="max-w-3xl space-y-4 rounded-2xl border bg-card p-6 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Identity verification</h2>
        <VerifiedBadge verified={Boolean(verification?.verified)} />
      </div>
      {verification ? (
        <p className="text-sm text-muted-foreground">
          {DOC_LABEL[verification.docType]} ({verification.issuingCountry}), {expired ? "expired on" : "valid until"} {verification.expiresOn}.
          {expired ? " Upload a new document to be verified again." : ""}
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">
          Add an ID card or passport to get the Verified user badge. It is optional. Used only to verify your identity. Only you can see it.
        </p>
      )}

      <input ref={fileRef} type="file" accept="image/jpeg,image/png" className="hidden" onChange={(e) => void upload(e.target.files?.[0])} />
      <div className="flex flex-wrap gap-3">
        <Button type="button" variant="outline" disabled={busy} onClick={() => fileRef.current?.click()}>
          <Upload /> {verification ? "Replace document" : "Upload document"}
        </Button>
        {verification && (
          <>
            <Button type="button" variant="outline" disabled={busy} onClick={() => void view()}>
              <FileCheck2 /> View document
            </Button>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setConfirmRemove(true)}>
              <Trash2 /> Remove document
            </Button>
          </>
        )}
      </div>
      {busy && <p className="text-sm text-muted-foreground" role="status">Working…</p>}
      {error && <p className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive" role="alert">{error}</p>}
      {imageUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={imageUrl} alt="Your identity document" referrerPolicy="no-referrer" className="max-h-96 rounded-xl border object-contain" />
      )}

      <AlertDialog open={confirmRemove} onOpenChange={setConfirmRemove}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove your document?</AlertDialogTitle>
            <AlertDialogDescription>The image is deleted and you lose the Verified user badge.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                setConfirmRemove(false);
                void remove();
              }}
            >
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
