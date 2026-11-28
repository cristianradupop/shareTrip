import type { Metadata } from "next";
import { redirect } from "next/navigation";
import type { DirectLookupResponse, InboxResponse } from "server-app/shared";
import { Inbox } from "@/components/chat/inbox";
import { apiFetch, apiGet } from "@/lib/api";
import { inboxHref } from "@/lib/chat";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Messages" };

const BASE = "/organizer/messages";

export default async function OrganizerMessagesPage({ searchParams }: PageProps<"/organizer/messages">) {
  const user = await requireUser();
  const { c, trip, with: withId } = await searchParams;
  const selectedId = typeof c === "string" && c ? c : null;
  const tripId = typeof trip === "string" && trip ? trip : null;
  const joinerId = typeof withId === "string" && withId ? withId : null;

  const { conversations } = await apiGet<InboxResponse>("/api/conversations");

  let draft = null;
  let unavailable = false;
  if (!selectedId && tripId) {
    // An organizer always names the person: without `with` there is nobody to message.
    const res = joinerId ? await apiFetch(`/api/conversations/direct?${new URLSearchParams({ tripId, joinerId })}`) : null;
    if (res?.ok) {
      const lookup = (await res.json()) as DirectLookupResponse;
      if (lookup.conversationId) redirect(inboxHref(BASE, { c: lookup.conversationId }));
      draft = { tripId, joinerId: joinerId ?? undefined, header: lookup.header };
    } else if (res && res.status >= 500) {
      throw new Error(`server-app direct lookup answered ${res.status}`);
    } else {
      unavailable = true;
    }
  }

  return (
    <div className="space-y-6">
      <header>
        <p className="text-sm font-medium text-primary">Inbox</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight sm:text-4xl">Messages</h1>
        <p className="mt-2 text-sm text-muted-foreground">Talk with your crews and with people interested in your trips.</p>
      </header>
      <Inbox conversations={conversations} selectedId={selectedId} draft={draft} unavailable={unavailable} currentUserId={user.id} basePath={BASE} />
    </div>
  );
}
