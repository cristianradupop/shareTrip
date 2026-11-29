import "server-only";
import { asc, count, desc, ilike, or, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { user } from "@/db/schema";
import { isAccountGender } from "@/lib/validators";
import { pageMeta } from "@/shared/pagination";
import type { AdminUserRow } from "@/shared/types";

// Postgres LIKE treats % and _ as wildcards and backslash as the escape character.
const escapeLike = (s: string) => s.replace(/[\\%_]/g, "\\$&");

export async function listUsers(opts: { q?: string; page: number; size: number; sort?: "newest" | "name" }) {
  const q = opts.q?.trim();
  const pattern = `%${escapeLike(q ?? "")}%`;
  const where = q
    ? or(
        ilike(user.email, pattern),
        ilike(user.username, pattern),
        ilike(user.firstName, pattern),
        ilike(user.lastName, pattern),
      )
    : undefined;

  const order = opts.sort === "name" ? [asc(sql`lower(${user.lastName})`), asc(user.id)] : [desc(user.createdAt), desc(user.id)];
  const readPage = (page: number) =>
    db
      .select()
      .from(user)
      .where(where)
      .orderBy(...order)
      .limit(opts.size)
      .offset((page - 1) * opts.size);

  const [[{ total }], firstRows] = await Promise.all([
    db.select({ total: count() }).from(user).where(where),
    readPage(opts.page),
  ]);
  const meta = pageMeta(opts.page, opts.size, total);
  const rows = meta.page === opts.page ? firstRows : await readPage(meta.page);

  const users: AdminUserRow[] = rows.map((u) => ({
    id: u.id,
    username: u.username,
    email: u.email,
    firstName: u.firstName,
    lastName: u.lastName,
    phone: u.phone,
    address: u.address,
    birthDate: u.birthDate,
    gender: isAccountGender(u.gender) ? u.gender : null,
    role: u.role === "admin" ? "admin" : "user",
    banned: Boolean(u.banned),
    image: u.image,
    createdAt: u.createdAt.toISOString(),
  }));
  return { users, ...meta };
}
