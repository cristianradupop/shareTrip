"use client";

import { Check, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { QUICK_GUIDE_STORAGE_KEY, quickGuideState } from "@/lib/joiner";

const STEP_COPY = {
  profile: { title: "Complete your profile", hint: "Add your photo and details so organizers get to know you.", href: "/joiner/profile", cta: "Open profile" },
  request: { title: "Request to join a crew", hint: "Pick a trip from the feed and send a request.", href: "/#trips", cta: "Browse trips" },
  chat: { title: "Plan together in Trip Chat", hint: "Send a message to your organizer or crew.", href: "/joiner/messages", cta: "Open messages" },
} as const;

type Props = { profileComplete: boolean; hasRequested: boolean; hasChatted: boolean };

export function QuickGuide({ profileComplete, hasRequested, hasChatted }: Props) {
  const [mounted, setMounted] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    let stored = false;
    try {
      stored = window.localStorage.getItem(QUICK_GUIDE_STORAGE_KEY) === "1";
    } catch {
      // storage unavailable: the guide simply stays visible
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads browser-only state once after mount
    setDismissed(stored);
    setMounted(true);
  }, []);

  function dismiss() {
    try {
      window.localStorage.setItem(QUICK_GUIDE_STORAGE_KEY, "1");
    } catch {
      // storage unavailable: hide for this visit only
    }
    setDismissed(true);
  }

  const { steps, visible } = quickGuideState({ profileComplete, hasRequested, hasChatted, dismissed });
  if (!mounted || !visible) return null;

  return (
    <section aria-label="Quick guide" className="relative rounded-[1.75rem] bg-card p-6 ring-1 ring-border sm:p-8">
      <button
        type="button"
        onClick={dismiss}
        aria-label="Dismiss quick guide"
        className="absolute right-4 top-4 flex size-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      >
        <X className="size-4" />
      </button>
      <p className="text-sm font-medium text-primary">Getting started</p>
      <h2 className="mt-1 text-2xl font-semibold tracking-tight text-foreground">Your quick guide</h2>
      <ol className="mt-5">
        {steps.map((step, index) => {
          const copy = STEP_COPY[step.id];
          const last = index === steps.length - 1;
          return (
            <li key={step.id} className="relative flex gap-4 pb-6 last:pb-0">
              {!last && <span aria-hidden className={`absolute left-4 top-9 h-[calc(100%-2.25rem)] w-px -translate-x-1/2 ${step.done ? "bg-primary" : "bg-border"}`} />}
              <span
                className={`relative z-10 flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${step.done ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground ring-1 ring-border"}`}
              >
                {step.done ? <Check className="size-4" aria-hidden /> : index + 1}
                {step.done && <span className="sr-only">Done</span>}
              </span>
              <div className="min-w-0 flex-1">
                <p className={`font-medium ${step.done ? "text-muted-foreground line-through" : "text-foreground"}`}>{copy.title}</p>
                <p className="text-sm text-muted-foreground">{copy.hint}</p>
                {!step.done && copy.href && (
                  <Link href={copy.href} className="mt-1 inline-block text-sm font-medium text-primary hover:underline">{copy.cta}</Link>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
