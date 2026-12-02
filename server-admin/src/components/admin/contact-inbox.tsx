"use client";

import { Mail, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import type { AdminContactMessage, PageMeta } from "server-app/shared";
import { UrlPagination } from "@/components/list-pagination";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button, buttonVariants } from "@/components/ui/button";
import { clientFetch } from "@/lib/client-api";

const TOPIC_LABELS: Record<string, string> = {
  general: "General question",
  trips: "Trips & join requests",
  account: "Account & verification",
  feedback: "Feedback",
};

const topicLabel = (topic: string) => TOPIC_LABELS[topic] ?? topic;

export function ContactInbox({ messages, meta }: { messages: AdminContactMessage[]; meta: PageMeta }) {
  const { total } = meta;
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [openId, setOpenId] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<AdminContactMessage | null>(null);

  function remove(id: string) {
    startTransition(async () => {
      const r = await clientFetch(`/api/admin/contact-messages/${id}`, { method: "DELETE" });
      if (r.ok) {
        toast.success("Message deleted");
        router.refresh();
      } else toast.error(r.error);
    });
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">{total} {total === 1 ? "message" : "messages"}</p>

      <div id="inbox-list" className="divide-y rounded-xl border bg-card">
        {messages.length === 0 && <p className="py-10 text-center text-muted-foreground">No messages yet.</p>}
        {messages.map((m) => {
          const open = openId === m.id;
          const subject = `Re: TripTogether — ${topicLabel(m.topic)}`;
          return (
            <div key={m.id} className="p-4">
              <button
                type="button"
                data-track="inbox-row"
                aria-expanded={open}
                className="block w-full space-y-1 text-left"
                onClick={() => setOpenId(open ? null : m.id)}
              >
                <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                  <span className="whitespace-nowrap text-muted-foreground">{new Date(m.createdAt).toISOString().slice(0, 10)}</span>
                  <span className="font-medium">{m.name}</span>
                  <span className="break-all text-muted-foreground">{m.email}</span>
                  <span className="rounded-full bg-muted px-2 py-0.5 text-xs">{topicLabel(m.topic)}</span>
                </span>
                {!open && <span className="line-clamp-2 block break-words text-sm text-muted-foreground">{m.message}</span>}
              </button>
              {open && (
                <div className="mt-3 space-y-3">
                  <p className="whitespace-pre-line break-words text-sm">{m.message}</p>
                  <div className="flex gap-2">
                    <a
                      href={`mailto:${encodeURIComponent(m.email)}?subject=${encodeURIComponent(subject)}`}
                      data-track="inbox-reply"
                      className={buttonVariants({ variant: "outline", size: "sm" })}
                    >
                      <Mail /> Reply
                    </a>
                    <Button variant="ghost" size="sm" data-track="inbox-delete" onClick={() => setToDelete(m)}>
                      <Trash2 /> Delete
                    </Button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {meta.total > 0 && <UrlPagination meta={meta} summary listId="inbox-list" />}

      <AlertDialog open={Boolean(toDelete)} onOpenChange={(o) => !o && setToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this message?</AlertDialogTitle>
            <AlertDialogDescription>{toDelete && `The message from ${toDelete.name} (${toDelete.email}) is removed permanently.`}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-track="inbox-delete-cancel">Cancel</AlertDialogCancel>
            <AlertDialogAction
              data-track="inbox-delete-confirm"
              onClick={() => {
                const id = toDelete?.id;
                setToDelete(null);
                if (id) remove(id);
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
