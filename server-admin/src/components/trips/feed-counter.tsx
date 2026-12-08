"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";

export type FeedCounterState = { filtered: boolean; total: number | undefined };

type Value = { state: FeedCounterState; publish: (next: FeedCounterState) => void };

const Context = createContext<Value | null>(null);

/** Lets the feed (right column) tell the sidebar counter (left column) how many trips match the filters. */
export function FeedCounterProvider({ initial, children }: { initial: FeedCounterState; children: ReactNode }) {
  const [state, setState] = useState(initial);
  const publish = useCallback(
    (next: FeedCounterState) =>
      setState((prev) => (prev.filtered === next.filtered && prev.total === next.total ? prev : next)),
    [],
  );
  const value = useMemo<Value>(() => ({ state, publish }), [state, publish]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function usePublishFeedCounter(next: FeedCounterState) {
  const ctx = useContext(Context);
  const publish = ctx?.publish;
  const { filtered, total } = next;
  useEffect(() => {
    publish?.({ filtered, total });
  }, [publish, filtered, total]);
}

/** "N destinations" without filters, "N trips match" with them (nothing until the count arrives). */
export function FeedCounter({ destinations }: { destinations: number }) {
  const t = useTranslations("home");
  const ctx = useContext(Context);
  const filtered = ctx?.state.filtered ?? false;
  const total = ctx?.state.total;
  if (filtered) {
    if (total === undefined) return null;
    return (
      <p className="mt-6 flex items-baseline gap-3" aria-live="polite">
        <span className="text-4xl font-semibold text-primary">{total}</span>{" "}
        <span className="text-sm text-muted-foreground">{t("tripsMatch", { count: total })}</span>
      </p>
    );
  }
  if (destinations === 0) return null;
  return (
    <p className="mt-6 flex items-baseline gap-3">
      <span className="text-4xl font-semibold text-primary">{destinations}</span>{" "}
      <span className="text-sm text-muted-foreground">{t("destinations", { count: destinations })}</span>
    </p>
  );
}
