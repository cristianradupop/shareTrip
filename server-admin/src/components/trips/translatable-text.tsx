"use client";

// A trip description with an on-device "Translate" button (desktop Chrome's built-in Translator API).
// The server and the first client render show the original text only; the button appears after mount
// when the description's language differs from the UI language. Nothing is sent anywhere or stored.
import { useEffect, useState } from "react";
import { Languages } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { baseLanguage, getBrowserTranslation, offerFor, translatePreservingLines } from "@/lib/browser-translate";

type Status = "idle" | "downloading" | "translating" | "translated" | "failed";

export function TranslatableText({
  text,
  className,
  buttonClassName,
}: {
  text: string;
  className?: string;
  /** e.g. "relative z-20" on the feed card, so the button sits above the card's stretched link. */
  buttonClassName?: string;
}) {
  const t = useTranslations("translate");
  const locale = useLocale();
  // Every piece of state is tagged with the text + UI language it belongs to, so a new text or a language
  // switch (router.refresh keeps client state) shows the original again without resetting state in an effect.
  const key = `${locale}|${text}`;
  const [offer, setOffer] = useState<{ key: string; source: string | null }>({ key: "", source: null });
  const [view, setView] = useState<{ key: string; status: Status; translated: string | null; show: boolean }>({
    key: "",
    status: "idle",
    translated: null,
    show: false,
  });
  const [percent, setPercent] = useState(0);

  const source = offer.key === key ? offer.source : null;
  const current = view.key === key ? view : { key, status: "idle" as Status, translated: null, show: false };
  const { status, translated } = current;
  const showTranslated = current.show;
  const setStatus = (s: Status) => setView((v) => ({ ...(v.key === key ? v : current), key, status: s }));
  const setShowTranslated = (show: boolean) => setView((v) => ({ ...(v.key === key ? v : current), key, show }));

  // Detect after mount only (SSR renders the original), and again when the text or UI language changes.
  useEffect(() => {
    let cancelled = false;
    const apis = getBrowserTranslation(globalThis);
    if (!apis) return;
    offerFor(text, locale, apis).then((o) => {
      if (!cancelled) setOffer({ key: `${locale}|${text}`, source: o?.source ?? null });
    });
    return () => {
      cancelled = true;
    };
  }, [text, locale]);

  async function translate() {
    if (!source) return;
    if (translated) {
      setShowTranslated(true);
      return;
    }
    if (status === "downloading" || status === "translating") return;
    const apis = getBrowserTranslation(globalThis);
    if (!apis) return setStatus("failed");
    try {
      setPercent(0);
      setStatus("translating");
      // create() runs inside this click, which is the user gesture a model download needs.
      const translator = await apis.translator.create({
        sourceLanguage: source,
        targetLanguage: baseLanguage(locale),
        monitor(m) {
          m.addEventListener("downloadprogress", (e) => {
            setStatus("downloading");
            setPercent(Math.round(e.loaded * 100));
          });
        },
      });
      setStatus("translating");
      const result = await translatePreservingLines(text, (s) => translator.translate(s)).finally(() => translator.destroy?.());
      setView({ key, status: "translated", translated: result, show: true });
    } catch {
      setStatus("failed");
    }
  }

  const busy = status === "downloading" || status === "translating";
  return (
    <>
      <p className={className} lang={showTranslated ? baseLanguage(locale) : undefined}>
        {showTranslated && translated ? translated : text}
      </p>
      {source && status !== "failed" && (
        <div className={cn("mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs", buttonClassName)}>
          {showTranslated ? (
            <>
              <span className="text-muted-foreground">{t("note")}</span>
              <button
                type="button"
                data-track="trip-show-original"
                onClick={() => setShowTranslated(false)}
                className="font-medium text-primary hover:underline"
              >
                {t("showOriginal")}
              </button>
            </>
          ) : (
            <button
              type="button"
              data-track="trip-translate"
              onClick={translate}
              disabled={busy}
              className="inline-flex items-center gap-1 font-medium text-primary hover:underline disabled:opacity-60"
            >
              <Languages className="size-3.5" aria-hidden />
              {status === "downloading"
                ? t("downloading", { percent })
                : status === "translating"
                  ? t("translating")
                  : t("translate")}
            </button>
          )}
        </div>
      )}
      {source && status === "failed" && <p className="mt-1 text-xs text-muted-foreground">{t("unavailable")}</p>}
    </>
  );
}
