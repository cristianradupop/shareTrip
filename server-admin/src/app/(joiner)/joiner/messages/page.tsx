import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import type { DirectLookupResponse, InboxResponse } from "server-app/shared";
import { Inbox } from "@/components/chat/inbox";
import { apiFetch, apiGet } from "@/lib/api";
import { inboxHref } from "@/lib/chat";
import { requireUser } from "@/lib/session";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("joiner.meta"))("messages") };
}

const BASE = "/joiner/messages";

export default async function JoinerMessagesPage({ searchParams }: PageProps<"/joiner/messages">) {
  const user = await requireUser();
  const t = await getTranslations("joiner.messages");
  const { c, trip } = await searchParams;
  const selectedId = typeof c === "string" && c ? c : null;
  const tripId = typeof trip === "string" && trip ? trip : null;

  const { conversations } = await apiGet<InboxResponse>("/api/conversations");

  let draft = null;
  let unavailable = false;
  if (!selectedId && tripId) {
    const res = await apiFetch(`/api/conversations/direct?${new URLSearchParams({ tripId })}`);
    if (res.ok) {
      const lookup = (await res.json()) as DirectLookupResponse;
      if (lookup.conversationId) redirect(inboxHref(BASE, { c: lookup.conversationId }));
      draft = { tripId, header: lookup.header };
    } else if (res.status >= 500) {
      throw new Error(`server-app direct lookup answered ${res.status}`);
    } else {
      unavailable = true;
    }
  }

  return (
    <div className="space-y-6">
      <header>
        <p className="text-sm font-medium text-primary">{t("eyebrow")}</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight sm:text-4xl">{t("title")}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{t("lead")}</p>
      </header>
      <Inbox conversations={conversations} selectedId={selectedId} draft={draft} unavailable={unavailable} currentUserId={user.id} basePath={BASE} />
    </div>
  );
}
