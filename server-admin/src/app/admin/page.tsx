import type { Metadata } from "next";
import { UsersTable } from "@/components/admin/users-table";
import type { AdminUsersResponse } from "server-app/shared";
import { apiGet } from "@/lib/api";
import { requireAdmin } from "@/lib/session";

export const metadata: Metadata = { title: "Manage users" };

export default async function AdminUsersPage({ searchParams }: PageProps<"/admin">) {
  const admin = await requireAdmin(); // checked again here: layouts do not protect direct data access
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";

  // Paging is parsed and clamped by server-app; the page only forwards it.
  const query = new URLSearchParams();
  if (q) query.set("q", q);
  if (typeof sp.page === "string") query.set("page", sp.page);
  if (typeof sp.size === "string") query.set("size", sp.size);
  if (typeof sp.sort === "string") query.set("sort", sp.sort);
  const { users, ...meta } = await apiGet<AdminUsersResponse>(`/api/admin/users?${query}`);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Manage users</h1>
        <p className="mt-1 text-muted-foreground">Create, edit, ban or remove accounts.</p>
      </div>
      <UsersTable users={users} meta={meta} q={q} currentUserId={admin.id} />
    </div>
  );
}
