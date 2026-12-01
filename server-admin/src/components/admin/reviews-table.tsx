"use client";

import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import type { AdminRatingRow, PageMeta } from "server-app/shared";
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
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { clientFetch } from "@/lib/client-api";

export function ReviewsTable({ ratings, meta }: { ratings: AdminRatingRow[]; meta: PageMeta }) {
  const { total } = meta;
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [toDelete, setToDelete] = useState<AdminRatingRow | null>(null);

  function remove(id: string) {
    startTransition(async () => {
      const r = await clientFetch(`/api/admin/ratings/${id}`, { method: "DELETE" });
      if (r.ok) {
        toast.success("Review deleted");
        router.refresh();
      } else toast.error(r.error);
    });
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">{total} {total === 1 ? "review" : "reviews"}</p>

      <div id="reviews-list" className="overflow-x-auto rounded-xl border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Date</TableHead>
              <TableHead>Stars</TableHead>
              <TableHead>Comment</TableHead>
              <TableHead>Reviewer</TableHead>
              <TableHead>Organizer</TableHead>
              <TableHead>Trip</TableHead>
              <TableHead className="w-12" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {ratings.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className="py-10 text-center text-muted-foreground">
                  No reviews yet.
                </TableCell>
              </TableRow>
            )}
            {ratings.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="whitespace-nowrap">{new Date(r.createdAt).toISOString().slice(0, 10)}</TableCell>
                <TableCell className="whitespace-nowrap font-medium">{r.stars} / 5</TableCell>
                <TableCell className="max-w-xs whitespace-normal break-words">{r.comment ?? "-"}</TableCell>
                <TableCell>{r.reviewerName}</TableCell>
                <TableCell>{r.organizerName}</TableCell>
                <TableCell>
                  {r.destinationCity}, {r.destinationCountry}
                </TableCell>
                <TableCell>
                  <Button variant="ghost" size="icon-sm" aria-label="Delete review" onClick={() => setToDelete(r)}>
                    <Trash2 />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {meta.total > 0 && <UrlPagination meta={meta} summary listId="reviews-list" />}

      <AlertDialog open={Boolean(toDelete)} onOpenChange={(o) => !o && setToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this review?</AlertDialogTitle>
            <AlertDialogDescription>
              {toDelete && `The ${toDelete.stars}-star review of ${toDelete.organizerName} by ${toDelete.reviewerName} is removed and the organizer's average is recalculated.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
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
