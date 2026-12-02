import type { FeedTrip } from "server-app/shared";
import type { FeedSnapshot } from "./feed-restore";

export type FeedState = {
  trips: FeedTrip[];
  /** Cursor that loaded the shown page (null = page 1). */
  pageCursor: string | null;
  /** Start cursor of every earlier page, oldest first (page 1 = null). */
  prevCursors: (string | null)[];
  nextCursor: string | null;
  size: number;
  gen: number;
  city: string | undefined;
  country?: string;
  /** `YYYY-MM`. */
  month?: string;
  /** Matching trips, from the first page of the current generation (undefined until it arrives). */
  total?: number;
  since: string;
  error: boolean;
};

export type FeedPage = { trips: FeedTrip[]; nextCursor: string | null; now?: string; total?: number };

export type FeedAction =
  | { type: "reset"; city: string | undefined; country?: string; month?: string }
  | { type: "sizeChanged"; size: number }
  | { type: "next" }
  | { type: "prev" }
  | { type: "toFirstPage" }
  | { type: "restore"; snapshot: FeedSnapshot }
  | { type: "pageLoaded"; gen: number; page: FeedPage }
  | { type: "failed"; gen: number }
  | { type: "tripPatched"; id: string; patch: Partial<FeedTrip> };

export function feedQuery(params: {
  city?: string;
  country?: string;
  month?: string;
  cursor?: string;
  since?: string;
  size?: number;
}) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) q.set(k, String(v));
  return q.toString();
}

export function mergeTrips(existing: FeedTrip[], incoming: FeedTrip[], mode: "append" | "prepend") {
  const known = new Set(existing.map((t) => t.id));
  const fresh = incoming.filter((t) => !known.has(t.id));
  return mode === "append" ? [...existing, ...fresh] : [...fresh, ...existing];
}

const firstPage = (state: FeedState): FeedState => ({
  ...state,
  trips: [],
  pageCursor: null,
  prevCursors: [],
  nextCursor: null,
  gen: state.gen + 1,
  error: false,
});

export function feedReducer(state: FeedState, action: FeedAction): FeedState {
  switch (action.type) {
    case "reset":
      return { ...firstPage(state), city: action.city, country: action.country, month: action.month, total: undefined };
    case "sizeChanged":
      return { ...firstPage(state), size: action.size };
    case "toFirstPage":
      return { ...state, pageCursor: null, prevCursors: [], gen: state.gen + 1, error: false };
    case "restore": {
      // The count belongs to the snapshot's filters (a later page carries none), never to the state it replaces.
      const { city, country, month, total, size, pageCursor, prevCursors, since } = action.snapshot;
      return { ...firstPage(state), city, country, month, total, size, pageCursor, prevCursors, since };
    }
    case "next":
      if (!state.nextCursor) return state;
      return {
        ...state,
        pageCursor: state.nextCursor,
        prevCursors: [...state.prevCursors, state.pageCursor],
        gen: state.gen + 1,
        error: false,
      };
    case "prev":
      if (state.prevCursors.length === 0) return state;
      return {
        ...state,
        pageCursor: state.prevCursors[state.prevCursors.length - 1],
        prevCursors: state.prevCursors.slice(0, -1),
        gen: state.gen + 1,
        error: false,
      };
    case "pageLoaded":
      if (action.gen !== state.gen) return state;
      return {
        ...state,
        trips: action.page.trips,
        nextCursor: action.page.nextCursor,
        // Only a page-1 response moves the baseline; later pages were read at a different time.
        since: state.pageCursor === null ? (action.page.now ?? state.since) : state.since,
        total: state.pageCursor === null && action.page.total !== undefined ? action.page.total : state.total,
        error: false,
      };
    case "tripPatched":
      if (!state.trips.some((t) => t.id === action.id)) return state;
      return { ...state, trips: state.trips.map((t) => (t.id === action.id ? { ...t, ...action.patch } : t)) };
    case "failed":
      return action.gen === state.gen ? { ...state, error: true } : state;
  }
}
