"use client";

import { useState } from "react";
import { INBOX_POLL_MS, type ConversationSummary, type InboxResponse } from "server-app/shared";
import { ConversationList } from "@/components/chat/conversation-list";
import { ConversationPane, type DraftConversation } from "@/components/chat/conversation-pane";
import { clientFetch } from "@/lib/client-api";
import { useVisibleInterval } from "@/lib/use-visible-interval";
import { cn } from "@/lib/utils";

type Props = {
  conversations: ConversationSummary[];
  selectedId: string | null;
  draft: DraftConversation | null;
  /** The URL asked for a conversation or draft that is not available. */
  unavailable: boolean;
  currentUserId: string;
  basePath: string;
};

/** Split-pane inbox shared by /joiner/messages and /organizer/messages. On narrow screens only one pane shows at a time. */
export function Inbox({ conversations: initial, selectedId, draft, unavailable, currentUserId, basePath }: Props) {
  const [seen, setSeen] = useState(initial);
  const [conversations, setConversations] = useState(initial);
  if (seen !== initial) {
    setSeen(initial);
    setConversations(initial);
  }

  useVisibleInterval(() => {
    void clientFetch<InboxResponse>("/api/conversations", { track: false }).then((res) => {
      if (res.ok) setConversations(res.conversations);
    });
  }, INBOX_POLL_MS);

  const paneOpen = selectedId !== null || draft !== null || unavailable;
  const selected = conversations.find((item) => item.id === selectedId);

  return (
    <div className="grid h-[calc(100dvh-14rem)] min-h-[28rem] overflow-hidden rounded-[1.5rem] border bg-card md:grid-cols-[20rem_1fr] lg:grid-cols-[24rem_1fr]">
      <aside className={cn("min-h-0 overflow-y-auto border-r", paneOpen ? "hidden md:block" : "block")}>
        <ConversationList conversations={conversations} selectedId={selectedId} basePath={basePath} />
      </aside>
      <section className={cn("min-h-0", paneOpen ? "block" : "hidden md:block")}>
        <ConversationPane
          key={selectedId ?? (unavailable ? "unavailable" : draft ? `draft-${draft.tripId}-${draft.joinerId ?? ""}` : "none")}
          conversationId={unavailable ? null : selectedId}
          draft={unavailable ? null : draft}
          forceUnavailable={unavailable}
          unreadHint={selected?.unread ?? 0}
          currentUserId={currentUserId}
          basePath={basePath}
        />
      </section>
    </div>
  );
}
