import "server-only";
import { count, getTableColumns, desc, ilike, or, sql } from "drizzle-orm";
import { db } from "@/db/client";
import { identityVerifications, user } from "@/db/schema";
import { isAccountGender } from "@/lib/validators";
import { pageMeta } from "@/shared/pagination";
import type { SortDir } from "@/shared/sort";
import { textKeyOrder } from "./sort-order";
import type { AdminUserRow } from "@/shared/types";

// Postgres LIKE treats % and _ as wildcards and backslash as the escape character.
const escapeLike = (s: string) => s.replace(/[\\%_]/g, "\\$&");

// Only the badge facts leave this layer: never the image path or the hash.
const toVerification = (docType: string | null, expiresOn: string | null, today: string): AdminUserRow["verification"] =>
  docType && expiresOn ? { status: expiresOn >= today ? "verified" : "expired", docType, expiresOn } : null;

const docColumn = (column: typeof identityVerifications.docType | typeof identityVerifications.expiresOn) =>
  sql<string | null>`(select ${column} from ${identityVerifications} where ${identityVerifications.userId} = ${user.id})`;

export async function listUsers(opts: { q?: string; page: number; size: number; sort?: SortDir }) {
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

  const d = opts.sort;
  const order = d
    ? [textKeyOrder(user.firstName, d), textKeyOrder(user.lastName, d), desc(user.createdAt), desc(user.id)]
    : [desc(user.createdAt), desc(user.id)];
  const readPage = (page: number) =>
    db
      .select({ ...getTableColumns(user), docType: docColumn(identityVerifications.docType), docExpiresOn: docColumn(identityVerifications.expiresOn) })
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

  const today = new Date().toISOString().slice(0, 10);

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
    verification: toVerification(u.docType, u.docExpiresOn, today),
  }));
  return { users, ...meta };
}
