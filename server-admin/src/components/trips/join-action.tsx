"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { FeedTrip, JoinState } from "server-app/shared";
import { trackInteraction } from "@/lib/analytics";
import { clientFetch } from "@/lib/client-api";
import { INTL_LOCALE, type Locale } from "@/i18n/config";
import { countryName } from "@/lib/country-name";
import { enumLabel } from "@/i18n/enum-label";
import { formatDateRange, formatMoney } from "@/lib/format";
import { joinActionView } from "@/lib/join-action";
import { LABEL_KEYS } from "@/lib/join-action-labels";
import { cn } from "@/lib/utils";

type Reply = { viewerState: JoinState; joined: number };

const ACCENT = "bg-primary text-primary-foreground hover:bg-primary/90";
const QUIET = "border-white/15 bg-white/10 text-white hover:bg-white/20 hover:text-white";

/** The join button of a feed card: request, withdraw and leave. `onPatched` receives the trip fields the server changed. */
export function JoinAction({
  trip,
  onPatched,
  loginNext,
  surface = "dark",
}: {
  trip: FeedTrip;
  onPatched: (patch: Pick<FeedTrip, "viewerState" | "joined">) => void;
  /** Where the logged-out Join link returns to after login (default: the feed). */
  loginNext?: string;
  /** "dark" for the feed card's photo footer (default); "light" on a light surface such as the trip page. */
  surface?: "dark" | "light";
}) {
  const t = useTranslations("join");
  const tEnums = useTranslations("enums");
  const intlLocale = INTL_LOCALE[useLocale() as Locale];
  const view = joinActionView(trip, loginNext);
  const text = (english: string) => (LABEL_KEYS[english] ? t(LABEL_KEYS[english]) : english);
  const quiet = surface === "dark" ? QUIET : undefined;
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  async function call(path: string, method: "POST" | "DELETE", success: string) {
    setBusy(true);
    const res = await clientFetch<Reply>(path, { method });
    setBusy(false);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    setConfirming(false);
    if (method === "POST") trackInteraction("join_request_sent");
    toast.success(success);
    onPatched({ viewerState: res.viewerState, joined: res.joined });
  }

  const requestPath = `/api/trips/${trip.id}/request`;

  if (view.href) {
    return (
      <Link href={view.href} data-track="join-trip" className={cn(buttonVariants({ size: "lg" }), ACCENT)}>
        {text(view.label)}
      </Link>
    );
  }

  const opensDialog = trip.viewerState === "join";
  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex flex-wrap items-center justify-end gap-2">
        {view.secondary === "withdraw" && (
          <Button variant="outline" size="lg" disabled={busy} data-track="join-withdraw" className={quiet} onClick={() => void call(requestPath, "DELETE", t("requestWithdrawn"))}>
            {t("withdraw")}
          </Button>
        )}
        {view.secondary === "leave" && (
          <Button variant="outline" size="lg" disabled={busy} data-track="join-leave" className={quiet} onClick={() => void call(`/api/trips/${trip.id}/membership`, "DELETE", t("leftTrip"))}>
            {t("leave")}
          </Button>
        )}
        <Button
          size="lg"
          disabled={view.disabled || (!opensDialog && Boolean(view.secondary))}
          data-track="join-trip"
          className={opensDialog ? ACCENT : view.secondary ? "bg-ink text-ink-foreground disabled:opacity-90" : undefined}
          onClick={opensDialog ? () => setConfirming(true) : undefined}
        >
          {text(view.label)}
        </Button>
      </div>
      {view.reason && <p className="text-xs text-muted-foreground">{text(view.reason)}</p>}

      <Dialog open={confirming} onOpenChange={(open) => !busy && setConfirming(open)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("dialogTitle", { city: trip.city, country: countryName(trip.country, intlLocale) })}</DialogTitle>
            <DialogDescription>{t("dialogBody", { name: trip.organizerName })}</DialogDescription>
          </DialogHeader>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            <dt className="text-muted-foreground">{t("dates")}</dt>
            <dd className="min-w-0 break-words text-right font-medium">{formatDateRange(trip.departureDate, trip.returnDate, intlLocale)}</dd>
            <dt className="text-muted-foreground">{t("budget")}</dt>
            <dd className="min-w-0 break-words text-right font-medium">{formatMoney(trip.budget, trip.currency, intlLocale)}</dd>
            <dt className="text-muted-foreground">{t("transport")}</dt>
            <dd className="min-w-0 break-words text-right font-medium">{enumLabel(tEnums, "transport", trip.transport)}</dd>
            <dt className="text-muted-foreground">{t("group")}</dt>
            <dd className="min-w-0 break-words text-right font-medium">{enumLabel(tEnums, "gender", trip.gender)}</dd>
          </dl>
          <DialogFooter>
            <Button variant="outline" disabled={busy} data-track="join-cancel" onClick={() => setConfirming(false)}>
              {t("cancel")}
            </Button>
            <Button disabled={busy} data-track="join-send-request" className={ACCENT} onClick={() => void call(requestPath, "POST", t("requestSent"))}>
              {busy ? t("sending") : t("send")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
