import type { Metadata } from "next";
import type { AdminContactMessagesResponse } from "server-app/shared";
import { ContactInbox } from "@/components/admin/contact-inbox";
import { apiGet } from "@/lib/api";
import { requireAdmin } from "@/lib/session";

export const metadata: Metadata = { title: "Inbox" };

export default async function AdminInboxPage({ searchParams }: PageProps<"/admin/inbox">) {
  await requireAdmin(); // checked again here: layouts do not protect direct data access
  const sp = await searchParams;

  // Paging is parsed and clamped by server-app; the page only forwards it.
  const query = new URLSearchParams();
  if (typeof sp.page === "string") query.set("page", sp.page);
  if (typeof sp.size === "string") query.set("size", sp.size);
  const { messages, ...meta } = await apiGet<AdminContactMessagesResponse>(`/api/admin/contact-messages?${query}`);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Inbox</h1>
        <p className="mt-1 text-muted-foreground">Messages from the contact form, newest first. Reply by email or delete a message.</p>
      </div>
      <ContactInbox messages={messages} meta={meta} />
    </div>
  );
}
