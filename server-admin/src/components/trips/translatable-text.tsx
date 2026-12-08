"use client";

// A trip description translated on the device by the browser's built-in Translator API (desktop Chrome).
// The server and the first client render show the original. After mount, if the description is in another
// language than the picked UI language: when the pair's model is already on the device it is translated
// automatically; otherwise a "Translate" button downloads the model on click (a download needs a user
// gesture). "Show original" toggles back. Nothing is sent anywhere or stored.
// With `googleFallback` (trip page only), browsers without the Translator API, or a device translation that
// failed, get a "Translate with Google" link instead: the text goes to Google only when the link is clicked.
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Languages } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import {
  baseLanguage,
  detectSourceOnClick,
  getBrowserTranslation,
  googleTranslateUrl,
  planFor,
  sharedTranslator,
  translatePreservingLines,
  type TranslationPlan,
} from "@/lib/browser-translate";

type Status = "idle" | "downloading" | "translating" | "translated" | "failed" | "same";
type View = { key: string; status: Status; translated: string | null; show: boolean };

const subscribeNothing = () => () => {};
const deviceSnapshot = () => (getBrowserTranslation(globalThis) ? "device" : "none");
const serverSnapshot = () => "unknown";

export function TranslatableText({
  text,
  className,
  buttonClassName,
  googleFallback = false,
}: {
  text: string;
  className?: string;
  /** e.g. "relative z-20" on the feed card, so the button sits above the card's stretched link. */
  buttonClassName?: string;
  /** Offer a "Translate with Google" link when the browser has no (working) built-in translator. */
  googleFallback?: boolean;
}) {
  const t = useTranslations("translate");
  const locale = useLocale();
  // "unknown" on the server and the first client render, so hydration matches and no link is rendered there.
  const device = useSyncExternalStore(subscribeNothing, deviceSnapshot, serverSnapshot);
  // All state is tagged with the text + UI language it belongs to, so a language switch (router.refresh keeps
  // client state) starts over for the new language without resetting state inside an effect.
  const key = `${locale}|${text}`;
  const [plan, setPlan] = useState<{ key: string; value: TranslationPlan | null }>({ key: "", value: null });
  const [view, setView] = useState<View>({ key: "", status: "idle", translated: null, show: false });
  const [percent, setPercent] = useState(0);
  // The text + language currently shown, so late results of an older run are ignored.
  const latest = useRef("");

  const current: View = view.key === key ? view : { key, status: "idle", translated: null, show: false };
  const offer = plan.key === key ? plan.value : null;
  const { status, translated, show } = current;
  const update = (patch: Partial<View>) => setView((v) => ({ ...(v.key === key ? v : current), ...patch, key }));

  async function run(source: string | null, viewKey: string, target: string, body: string, auto: boolean) {
    // Updates for a text/language the component no longer shows (a quick language switch) are dropped.
    const set = (patch: Partial<View>) => {
      if (latest.current !== viewKey) return;
      setView((v) => ({ ...(v.key === viewKey ? v : { key: viewKey, status: "idle", translated: null, show: false }), ...patch, key: viewKey }));
    };
    const apis = getBrowserTranslation(globalThis);
    if (!apis) return set({ status: "failed" });
    let from = source;
    try {
      setPercent(0);
      set({ status: "translating" });
      from = source ?? (await detectSourceOnClick(body, target, apis));
      if (!from) return set({ status: "same" });
      if (!source) {
        // The detector model just downloaded: if the pair still needs a download and the click's activation has
        // expired, keep the button (now with a known language) so the next click can download the pair.
        const pair = await apis.translator.availability({ sourceLanguage: from, targetLanguage: baseLanguage(target) });
        const active = (globalThis as { navigator?: { userActivation?: { isActive: boolean } } }).navigator?.userActivation?.isActive;
        if (pair !== "available" && active === false) {
          if (latest.current === viewKey) setPlan({ key: viewKey, value: { mode: "button", source: from } });
          return set({ status: "idle" });
        }
      }
      const translator = await sharedTranslator(apis.translator, from, baseLanguage(target), (m) => {
        m.addEventListener("downloadprogress", (e) => {
          set({ status: "downloading" });
          setPercent(Math.round(e.loaded * 100));
        });
      });
      set({ status: "translating" });
      const result = await translatePreservingLines(body, (s) => translator.translate(s));
      set({ status: "translated", translated: result, show: true });
    } catch {
      if (!auto) return set({ status: "failed" });
      // An automatic translation that fails falls back quietly to the Translate button.
      if (latest.current === viewKey) setPlan({ key: viewKey, value: { mode: "button", source: from } });
      set({ status: "idle" });
    }
  }

  // After mount (SSR renders the original) and on every text or UI language change: plan, and translate right
  // away when the model is already on the device.
  useEffect(() => {
    let cancelled = false;
    const k = `${locale}|${text}`;
    latest.current = k;
    const apis = getBrowserTranslation(globalThis);
    if (!apis) return;
    planFor(text, locale, apis).then((p) => {
      if (cancelled) return;
      setPlan({ key: k, value: p });
      if (p?.mode === "auto") void run(p.source, k, locale, text, true);
    });
    return () => {
      cancelled = true;
    };
    // run() reads only its arguments, the `latest` ref and stable state setters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, locale]);

  function onTranslate() {
    if (translated) return update({ show: true });
    if (status === "downloading" || status === "translating" || !offer) return;
    // Called synchronously from the click, so the click still counts as the gesture a model download needs.
    void run(offer.source, key, locale, text, false);
  }

  const busy = status === "downloading" || status === "translating";
  const visible = offer && status !== "failed" && status !== "same";
  const showGoogle = googleFallback && text.trim() !== "" && (device === "none" || (!!offer && status === "failed"));
  const googleLink = (
    <a
      href={googleTranslateUrl(text, locale)}
      target="_blank"
      rel="noopener noreferrer"
      title={t("googleTitle")}
      data-track="trip-translate-google"
      className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
    >
      <Languages className="size-3.5" aria-hidden />
      {t("google")}
    </a>
  );
  return (
    <>
      <p className={className} lang={show && translated ? baseLanguage(locale) : undefined}>
        {show && translated ? translated : text}
      </p>
      {visible && (
        <div className={cn("mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs", buttonClassName)}>
          {show && translated ? (
            <>
              <span className="text-muted-foreground">{t("note")}</span>
              <button
                type="button"
                data-track="trip-show-original"
                onClick={() => update({ show: false })}
                className="font-medium text-primary hover:underline"
              >
                {t("showOriginal")}
              </button>
            </>
          ) : (
            <button
              type="button"
              data-track="trip-translate"
              onClick={onTranslate}
              disabled={busy}
              className="inline-flex items-center gap-1 font-medium text-primary hover:underline disabled:opacity-60"
            >
              <Languages className="size-3.5" aria-hidden />
              {status === "downloading" ? t("downloading", { percent }) : status === "translating" ? t("translating") : t("translate")}
            </button>
          )}
        </div>
      )}
      {offer && status === "failed" && !showGoogle && <p className="mt-1 text-xs text-muted-foreground">{t("unavailable")}</p>}
      {showGoogle && <div className={cn("mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs", buttonClassName)}>{googleLink}</div>}
    </>
  );
}
