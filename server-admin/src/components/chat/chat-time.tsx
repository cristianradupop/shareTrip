"use client";

import { useSyncExternalStore } from "react";
import { formatChatTime } from "@/lib/chat";

const subscribe = () => () => {};

/**
 * Message time in the viewer's own time zone. The server renders in UTC (Vercel) and the
 * browser in local time, so the text is only filled in on the client to avoid a hydration mismatch.
 */
export function ChatTime({ iso, className }: { iso: string; className?: string }) {
  const onClient = useSyncExternalStore(subscribe, () => true, () => false);
  return (
    <time dateTime={iso} className={className}>
      {onClient ? formatChatTime(iso) : ""}
    </time>
  );
}
