import "server-only";
import { sql, type AnyColumn, type SQL } from "drizzle-orm";
import type { SortDir } from "@/shared/sort";

// Case-insensitive text key with blanks last in both directions (Postgres puts NULLs first on DESC by default).
export function textKeyOrder(col: AnyColumn | SQL, dir: SortDir): SQL {
  const direction = dir === "asc" ? sql`asc` : sql`desc`;
  return sql`nullif(lower(trim(${col})), '') ${direction} nulls last`;
}
