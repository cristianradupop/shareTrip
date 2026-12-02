import { MessageSquare } from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import type { ConversationSummary } from "server-app/shared";
import { TripCover } from "@/components/trips/trip-cover";
import { ChatTime } from "@/components/chat/chat-time";
import { VerifiedBadge } from "@/components/verified-badge";
import { inboxHref } from "@/lib/chat";
import { cn } from "@/lib/utils";

export function conversationTitle(item: { destinationCity: string; destinationCountry: string }) {
  return `${item.destinationCity}, ${item.destinationCountry}`;
}

export function ConversationList({ conversations, selectedId, basePath }: { conversations: ConversationSummary[]; selectedId: string | null; basePath: string }) {
  const t = useTranslations("chat.list");
  if (conversations.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
        <span className="flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          <MessageSquare className="size-6" />
        </span>
        <p className="font-medium">{t("emptyTitle")}</p>
        <p className="text-sm text-muted-foreground">{t("emptyHint")}</p>
      </div>
    );
  }

  return (
    <ul className="divide-y">
      {conversations.map((item) => (
        <li key={item.id}>
          <Link
            href={inboxHref(basePath, { c: item.id })}
            aria-current={item.id === selectedId ? "page" : undefined}
            data-track="chat-conversation-open"
            className={cn("flex items-center gap-3 px-4 py-3 hover:bg-muted/60", item.id === selectedId && "bg-primary/8")}
          >
            <span className="relative size-12 shrink-0 overflow-hidden rounded-xl bg-muted">
              <TripCover seed={item.destinationCity} photoUrl={item.photoUrl} sizes="48px" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-baseline justify-between gap-2">
                <span className="truncate text-sm font-semibold">{conversationTitle(item)}</span>
                <ChatTime iso={item.lastActivityAt} className="shrink-0 text-xs text-muted-foreground" />
              </span>
              <span className="block truncate text-xs text-muted-foreground">
                {item.kind === "direct" && item.counterpart ? t("direct", { name: item.counterpart.name }) : t("group")}
                {item.kind === "direct" && item.counterpart?.verified ? <VerifiedBadge verified className="ml-2 align-middle" /> : null}
              </span>
              <span className="mt-0.5 flex items-center justify-between gap-2">
                <span className={cn("truncate text-sm", item.unread > 0 ? "font-medium" : "text-muted-foreground")}>
                  {item.lastMessage ? `${item.lastMessage.senderName}: ${item.lastMessage.body}` : t("noMessages")}
                </span>
                {item.unread > 0 ? (
                  <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-primary px-1.5 text-xs font-semibold text-primary-foreground">
                    {item.unread > 9 ? "9+" : item.unread}
                  </span>
                ) : null}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
