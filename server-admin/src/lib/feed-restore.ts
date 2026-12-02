import { PAGE_SIZES } from "server-app/shared";
import type { FeedState } from "./feed-state";

export const FEED_RESTORE_KEY = "tt_feed_return";
export const FEED_RESTORE_TTL_MS = 1_800_000;

export type FeedSnapshot = Pick<FeedState, "city" | "country" | "month" | "total" | "size" | "pageCursor" | "prevCursors" | "since"> & {
  savedAt: number;
};

export function snapshotOf(state: FeedState, now: number): FeedSnapshot {
  const { city, country, month, total, size, pageCursor, prevCursors, since } = state;
  return { city, country, month, total, size, pageCursor, prevCursors, since, savedAt: now };
}

const isCursor = (v: unknown): v is string | null => v === null || typeof v === "string";

export function parseSnapshot(raw: string | null, now: number): FeedSnapshot | null {
  if (!raw) return null;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof data !== "object" || data === null) return null;
  const { city, country, month, total, size, pageCursor, prevCursors, since, savedAt } = data as Record<string, unknown>;
  if (city !== undefined && typeof city !== "string") return null;
  if (country !== undefined && typeof country !== "string") return null;
  if (month !== undefined && typeof month !== "string") return null;
  if (total !== undefined && (typeof total !== "number" || !Number.isInteger(total) || total < 0)) return null;
  if (typeof size !== "number" || !(PAGE_SIZES as readonly number[]).includes(size)) return null;
  if (!isCursor(pageCursor)) return null;
  if (!Array.isArray(prevCursors) || !prevCursors.every(isCursor)) return null;
  if (typeof since !== "string" || Number.isNaN(Date.parse(since))) return null;
  if (typeof savedAt !== "number" || now - savedAt > FEED_RESTORE_TTL_MS) return null;
  return { city, country, month, total, size, pageCursor, prevCursors, since, savedAt };
}

export function isPlainClick(e: {
  button: number;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  defaultPrevented: boolean;
}): boolean {
  return e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && !e.defaultPrevented;
}
