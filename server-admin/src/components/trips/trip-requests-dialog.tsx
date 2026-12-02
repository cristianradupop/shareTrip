"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { UserAvatar } from "@/components/user-menu";
import { inboxHref } from "@/lib/chat";
import { clientFetch } from "@/lib/client-api";
import { accountGenderLabel } from "@/lib/format";
import { DEFAULT_PAGE_SIZE, type OrganizerTrip, type PageMeta, type TripPeopleResponse, type TripPerson } from "server-app/shared";
import { ListPagination } from "@/components/list-pagination";
import { VerifiedBadge } from "@/components/verified-badge";

type Paging = { pending: { page: number; size: number }; members: { page: number; size: number } };

const FIRST_PAGES: Paging = {
  pending: { page: 1, size: DEFAULT_PAGE_SIZE },
  members: { page: 1, size: DEFAULT_PAGE_SIZE },
};

/** "Requests (n)" button of an organizer trip card: lists pending requests and members, and decides on requests. */
export function TripRequestsDialog({ trip, label = "Requests" }: { trip: OrganizerTrip; label?: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [people, setPeople] = useState<TripPeopleResponse | null>(null);
  const [paging, setPaging] = useState<Paging>(FIRST_PAGES);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function load(next: Paging = paging) {
    setLoading(true);
    const query = new URLSearchParams({
      pendingPage: String(next.pending.page),
      pendingSize: String(next.pending.size),
      membersPage: String(next.members.page),
      membersSize: String(next.members.size),
    });
    const res = await clientFetch<TripPeopleResponse>(`/api/organizer/trips/${trip.id}/requests?${query}`);
    setLoading(false);
    if (res.ok) {
      setPeople({ pending: res.pending, members: res.members, pendingMeta: res.pendingMeta, membersMeta: res.membersMeta });
      // The server clamps a page past the end (e.g. after the last request of a page was decided); keep what it returned.
      setPaging({
        pending: { page: res.pendingMeta.page, size: res.pendingMeta.size },
        members: { page: res.membersMeta.page, size: res.membersMeta.size },
      });
      setLoadError(null);
    } else {
      setLoadError(res.error);
    }
  }

  function onOpenChange(next: boolean) {
    setOpen(next);
    if (next) {
      setPeople(null);
      setPaging(FIRST_PAGES);
      void load(FIRST_PAGES);
    }
  }

  function changeSection(section: "pending" | "members", page: number, size: number) {
    void load({ ...paging, [section]: { page, size } });
  }

  async function decide(userId: string, action: "approve" | "decline") {
    setBusyId(userId);
    const res = await clientFetch<{ autoDeclined?: number }>(`/api/organizer/trips/${trip.id}/requests/${userId}`, {
      method: "PATCH",
      json: { action },
    });
    setBusyId(null);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    const auto = action === "approve" ? (res.autoDeclined ?? 0) : 0;
    toast.success(
      action === "approve"
        ? `Request approved${auto > 0 ? `. The trip is full, so ${auto} other ${auto === 1 ? "request was" : "requests were"} declined` : ""}`
        : "Request declined",
    );
    await load();
    router.refresh();
  }

  return (
    <>
      <Button variant="outline" size="sm" data-track="org-trip-requests" onClick={() => onOpenChange(true)}>
        {label}
        {trip.pending > 0 && <Badge className="ml-1 bg-primary text-primary-foreground">{trip.pending}</Badge>}
      </Button>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {trip.destinationCity}, {trip.destinationCountry}
            </DialogTitle>
            <DialogDescription>Decide who joins this trip.</DialogDescription>
          </DialogHeader>

          {loadError && (
            <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">
              {loadError}
            </p>
          )}
          {!people && !loadError && <p className="text-sm text-muted-foreground">Loading…</p>}

          {people && (
            <div className="space-y-5">
              <section className="space-y-2">
                <h4 className="text-sm font-semibold">Pending requests ({people.pendingMeta.total})</h4>
                {people.pending.length === 0 && <p className="text-sm text-muted-foreground">No pending requests.</p>}
                {people.pending.map((p) => (
                  <div key={p.userId} className="flex items-center gap-3">
                    <PersonInfo person={p} />
                    <MessageLink tripId={trip.id} person={p} />
                    <Button size="sm" disabled={busyId === p.userId} onClick={() => void decide(p.userId, "approve")}>
                      Approve
                    </Button>
                    <Button variant="outline" size="sm" disabled={busyId === p.userId} onClick={() => void decide(p.userId, "decline")}>
                      Decline
                    </Button>
                  </div>
                ))}
                {people.pendingMeta.total > 0 && (
                  <SectionPagination meta={people.pendingMeta} busy={loading} onChange={(p, s) => changeSection("pending", p, s)} />
                )}
              </section>
              <section className="space-y-2">
                <h4 className="text-sm font-semibold">Approved members ({people.membersMeta.total})</h4>
                {people.members.length === 0 && <p className="text-sm text-muted-foreground">Nobody has joined yet.</p>}
                {people.members.map((p) => (
                  <div key={p.userId} className="flex items-center gap-3">
                    <PersonInfo person={p} />
                    <MessageLink tripId={trip.id} person={p} />
                  </div>
                ))}
                {people.membersMeta.total > 0 && (
                  <SectionPagination meta={people.membersMeta} busy={loading} onChange={(p, s) => changeSection("members", p, s)} />
                )}
              </section>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function SectionPagination({ meta, busy, onChange }: { meta: PageMeta; busy: boolean; onChange: (page: number, size: number) => void }) {
  return (
    <ListPagination
      size={meta.size}
      hasPrev={meta.page > 1}
      hasNext={meta.page < meta.pages}
      onPrev={() => onChange(meta.page - 1, meta.size)}
      onNext={() => onChange(meta.page + 1, meta.size)}
      onSizeChange={(size) => onChange(1, size)}
      busy={busy}
    />
  );
}

function MessageLink({ tripId, person }: { tripId: string; person: TripPerson }) {
  return (
    <Link
      href={inboxHref("/organizer/messages", { trip: tripId, with: person.userId })}
      className="inline-flex h-7 items-center justify-center rounded-lg border border-border bg-background px-2.5 text-[0.8rem] font-medium transition-colors hover:bg-muted"
    >
      Message
    </Link>
  );
}

function PersonInfo({ person }: { person: TripPerson }) {
  const genderLabel = accountGenderLabel(person.gender);
  return (
    <div className="flex min-w-0 flex-1 items-center gap-3">
      <UserAvatar name={person.name} image={person.image} className="size-9" />
      <div className="min-w-0">
        <p className="flex items-center gap-2 text-sm font-medium">
          <span className="truncate">{person.name}</span>
          <VerifiedBadge verified={person.verified} />
        </p>
        <p className="text-xs text-muted-foreground">
          {person.age} years{genderLabel ? `, ${genderLabel}` : ""}
        </p>
      </div>
    </div>
  );
}
