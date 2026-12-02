"use client";

import { ArrowLeft, Send } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  CHAT_MESSAGE_MAX,
  CHAT_POLL_MS,
  type ChatMessage,
  type ConversationDetail,
  type ConversationHeader,
  type MessagesResponse,
  type PostMessageResponse,
} from "server-app/shared";
import { CrewDrawer } from "@/components/chat/crew-drawer";
import { conversationTitle } from "@/components/chat/conversation-list";
import { MessageBubble, PersonAvatar } from "@/components/chat/message-bubble";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { TripCover } from "@/components/trips/trip-cover";
import { INTL_LOCALE, type Locale } from "@/i18n/config";
import { clientFetch } from "@/lib/client-api";
import { mergeMessages, pollAfter, inboxHref } from "@/lib/chat";
import { VerifiedBadge } from "@/components/verified-badge";
import { formatDateRange } from "@/lib/format";
import { useVisibleInterval } from "@/lib/use-visible-interval";

export type DraftConversation = { tripId: string; joinerId?: string; header: ConversationHeader };

type Props = {
  /** Existing conversation id; null for a draft DM. */
  conversationId: string | null;
  draft: DraftConversation | null;
  /** Unread count from the inbox when the conversation was opened. */
  unreadHint: number;
  currentUserId: string;
  basePath: string;
  /** The page already knows the requested conversation or draft cannot be opened. */
  forceUnavailable?: boolean;
};

/** Right pane of the inbox. Mount it with `key` = conversation id so state resets when the selection changes. */
export function ConversationPane({ conversationId, draft, unreadHint, currentUserId, basePath, forceUnavailable = false }: Props) {
  const t = useTranslations("chat.pane");
  const intlLocale = INTL_LOCALE[useLocale() as Locale];
  const router = useRouter();
  const [detail, setDetail] = useState<ConversationDetail | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(conversationId !== null);
  const [unavailable, setUnavailable] = useState(forceUnavailable);
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const polling = useRef(false);
  const listRef = useRef<HTMLUListElement>(null);
  const lastId = messages[messages.length - 1]?.id;

  const header: ConversationHeader | null = detail ?? draft?.header ?? null;

  async function markRead(id: string) {
    const res = await clientFetch(`/api/conversations/${id}/read`, { json: {}, track: false });
    if (res.ok) router.refresh();
  }

  useEffect(() => {
    if (!conversationId) return;
    let cancelled = false;
    (async () => {
      const [detailRes, messagesRes] = await Promise.all([
        clientFetch<{ conversation: ConversationDetail }>(`/api/conversations/${conversationId}`),
        clientFetch<MessagesResponse>(`/api/conversations/${conversationId}/messages`),
      ]);
      if (cancelled) return;
      if (!detailRes.ok || !messagesRes.ok) {
        setUnavailable(true);
      } else {
        setDetail(detailRes.conversation);
        setMessages(messagesRes.messages);
        setHasMore(messagesRes.hasMore);
        if (unreadHint > 0 || messagesRes.messages.some((msg) => msg.senderId !== currentUserId)) void markRead(conversationId);
      }
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once per mounted conversation (the pane is keyed by id)
  }, [conversationId]);

  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [lastId]);

  async function poll() {
    if (!conversationId || !detail || polling.current) return;
    polling.current = true;
    try {
      const after = pollAfter(messages);
      const query = after ? `?after=${encodeURIComponent(after)}` : "";
      const res = await clientFetch<MessagesResponse>(`/api/conversations/${conversationId}/messages${query}`, { track: false });
      if (!res.ok || res.messages.length === 0) return;
      const known = new Set(messages.map((msg) => msg.id));
      const fromOthers = res.messages.some((msg) => !known.has(msg.id) && msg.senderId !== currentUserId);
      setMessages((current) => mergeMessages(current, res.messages));
      if (fromOthers) void markRead(conversationId);
    } finally {
      polling.current = false;
    }
  }

  useVisibleInterval(() => void poll(), conversationId && detail ? CHAT_POLL_MS : null);

  async function loadOlder() {
    if (!conversationId || messages.length === 0) return;
    const res = await clientFetch<MessagesResponse>(
      `/api/conversations/${conversationId}/messages?before=${encodeURIComponent(messages[0].createdAt)}`,
    );
    if (!res.ok) return setError(res.error);
    setMessages((current) => mergeMessages(current, res.messages));
    setHasMore(res.hasMore);
  }

  async function send() {
    const text = body.trim();
    if (!text || sending || !header?.canPost) return;
    setSending(true);
    setError(null);
    if (conversationId) {
      const res = await clientFetch<PostMessageResponse>(`/api/conversations/${conversationId}/messages`, { json: { body: text } });
      if (res.ok) {
        setMessages((current) => mergeMessages(current, [res.message]));
        setBody("");
      } else {
        setError(res.error);
      }
    } else if (draft) {
      const res = await clientFetch<PostMessageResponse>("/api/conversations/direct", {
        json: { tripId: draft.tripId, joinerId: draft.joinerId, body: text },
      });
      if (res.ok) {
        router.replace(inboxHref(basePath, { c: res.conversationId }));
        router.refresh();
        return;
      }
      setError(res.error);
    }
    setSending(false);
  }

  if (unavailable || (!conversationId && !draft)) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center">
        <p className="font-medium">{unavailable ? t("unavailableTitle") : t("select")}</p>
        {unavailable ? <p className="text-sm text-muted-foreground">{t("unavailableHint")}</p> : null}
        <Link href={basePath} data-track="chat-back-to-messages" className="text-sm font-medium text-primary hover:underline">{t("backToMessages")}</Link>
      </div>
    );
  }

  const counterpart = header?.counterpart ?? null;
  const remaining = CHAT_MESSAGE_MAX - body.length;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-3 border-b px-4 py-3">
        <Link href={basePath} aria-label={t("backToConversations")} data-track="chat-back" className="-ml-1 rounded-full p-1.5 hover:bg-muted md:hidden">
          <ArrowLeft className="size-5" />
        </Link>
        {header ? (
          <>
            <span className="relative size-11 shrink-0 overflow-hidden rounded-xl bg-muted">
              <TripCover seed={header.destinationCity} photoUrl={header.photoUrl} sizes="44px" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="truncate font-semibold">{conversationTitle(header)}</h2>
              <p className="truncate text-xs text-muted-foreground">
                {formatDateRange(header.departureDate, header.returnDate, intlLocale)} · {t("travelers", { count: header.participants })}
                {header.tripStatus === "cancelled" ? ` · ${t("cancelled")}` : ""}
              </p>
            </div>
            {header.kind === "direct" && counterpart ? (
              <div className="flex shrink-0 items-center gap-2 text-sm">
                <PersonAvatar name={counterpart.name} image={counterpart.image} size="sm" />
                <span className="hidden max-w-32 truncate sm:inline">{counterpart.name}</span>
                <VerifiedBadge verified={counterpart.verified} className="hidden sm:inline-flex" />
              </div>
            ) : null}
          </>
        ) : null}
      </div>

      {detail && detail.kind === "group" ? <CrewDrawer crew={detail.crew} /> : null}

      <ul ref={listRef} className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-4" aria-live="polite">
        {hasMore ? (
          <li className="text-center">
            <Button type="button" variant="outline" size="sm" data-track="chat-load-older" onClick={() => void loadOlder()}>{t("loadOlder")}</Button>
          </li>
        ) : null}
        {loading ? <li className="py-8 text-center text-sm text-muted-foreground">{t("loading")}</li> : null}
        {!loading && messages.length === 0 ? (
          <li className="py-8 text-center text-sm text-muted-foreground">
            {draft ? (counterpart ? t("writeFirstTo", { name: counterpart.name }) : t("writeFirst")) : t("noMessagesHello")}
          </li>
        ) : null}
        {messages.map((message) => (
          <MessageBubble key={message.id} message={message} mine={message.senderId === currentUserId} showBadge={header?.kind === "group"} />
        ))}
      </ul>

      <form
        className="border-t p-3"
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        {header && !header.canPost ? (
          <p className="px-1 py-2 text-sm text-muted-foreground">
            {header.tripStatus === "cancelled" ? t("readOnlyCancelled") : t("cannotPost")}
          </p>
        ) : (
          <>
            {error ? <p role="alert" className="mb-2 text-sm text-destructive">{error}</p> : null}
            <div className="flex items-end gap-2">
              <Textarea
                value={body}
                onChange={(event) => setBody(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    void send();
                  }
                }}
                maxLength={CHAT_MESSAGE_MAX}
                rows={1}
                placeholder={t("placeholder")}
                aria-label={t("messageLabel")}
                disabled={loading}
                className="max-h-32 min-h-10 flex-1 resize-none"
              />
              <Button type="submit" size="icon" aria-label={t("send")} data-track="chat-send" disabled={sending || loading || body.trim().length === 0}>
                <Send className="size-4" />
              </Button>
            </div>
            {remaining <= 200 ? <p className="mt-1 text-right text-xs text-muted-foreground">{t("charsLeft", { count: remaining })}</p> : null}
          </>
        )}
      </form>
    </div>
  );
}
