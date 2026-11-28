import type { ChatMessage } from "server-app/shared";

const byTime = (a: ChatMessage, b: ChatMessage) =>
  a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;

/** Merges polled messages into the list: dedupe by id, sorted by (createdAt, id). */
export function mergeMessages(current: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] {
  if (incoming.length === 0) return current;
  const byId = new Map<string, ChatMessage>();
  for (const msg of current) byId.set(msg.id, msg);
  for (const msg of incoming) byId.set(msg.id, msg);
  return [...byId.values()].sort(byTime);
}

/** `after` cursor for the next poll: newest message minus 10 s (overlap absorbs clock and commit skew), null when empty. */
export function pollAfter(messages: ChatMessage[]): string | null {
  if (messages.length === 0) return null;
  const newest = Math.max(...messages.map((msg) => Date.parse(msg.createdAt)));
  return new Date(newest - 10_000).toISOString();
}

/** Inbox URL: `c` opens a conversation, `trip` (+ `with`) opens a DM draft. */
export function inboxHref(base: string, params: { c?: string; trip?: string; with?: string }): string {
  const query = new URLSearchParams();
  if (params.c) query.set("c", params.c);
  if (params.trip) query.set("trip", params.trip);
  if (params.with) query.set("with", params.with);
  const qs = query.toString();
  return qs ? `${base}?${qs}` : base;
}

/** Short time for a message: the clock today, otherwise the date. */
export function formatChatTime(iso: string, now: Date = new Date()): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  if (date.toDateString() === now.toDateString()) {
    return date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  }
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}
