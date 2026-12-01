import type { Metadata } from "next";
import type { AdminRatingsResponse } from "server-app/shared";
import { ReviewsTable } from "@/components/admin/reviews-table";
import { apiGet } from "@/lib/api";
import { requireAdmin } from "@/lib/session";

export const metadata: Metadata = { title: "Reviews" };

export default async function AdminReviewsPage({ searchParams }: PageProps<"/admin/reviews">) {
  await requireAdmin(); // checked again here: layouts do not protect direct data access
  const sp = await searchParams;

  // Paging is parsed and clamped by server-app; the page only forwards it.
  const query = new URLSearchParams();
  if (typeof sp.page === "string") query.set("page", sp.page);
  if (typeof sp.size === "string") query.set("size", sp.size);
  const { ratings, ...meta } = await apiGet<AdminRatingsResponse>(`/api/admin/ratings?${query}`);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Reviews</h1>
        <p className="mt-1 text-muted-foreground">Every organizer review, newest first. Admins can delete a review.</p>
      </div>
      <ReviewsTable ratings={ratings} meta={meta} />
    </div>
  );
}
