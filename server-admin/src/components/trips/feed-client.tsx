"use client";

import { Loader2, MapPinned, RefreshCw } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ListPagination } from "@/components/list-pagination";
import { usePublishFeedCounter } from "@/components/trips/feed-counter";
import { FeedFiltersBar } from "@/components/trips/feed-filters-bar";
import { FeedTripCard } from "@/components/trips/feed-trip-card";
import { JoinAction } from "@/components/trips/join-action";
import { DEFAULT_PAGE_SIZE, type FeedPage, type FeedTrip } from "server-app/shared";
import { clientFetch } from "@/lib/client-api";
import { filtersToSearch, hasFilters, parseFilters, type FeedFilters, type FeedPlace } from "@/lib/feed-filters";
import { FEED_RESTORE_KEY, parseSnapshot, snapshotOf } from "@/lib/feed-restore";
import { feedQuery, feedReducer, type FeedState } from "@/lib/feed-state";

const sameFilters = (a: FeedFilters, b: FeedFilters) => a.city === b.city && a.country === b.country && a.month === b.month;

/** Writes the filters into the address bar without a server render: Next keeps `useSearchParams` in sync. */
function writeFiltersToUrl(search: string) {
  window.history.replaceState(null, "", search ? `?${search}` : window.location.pathname);
}

export function FeedClient({
  initialTrips,
  initialCursor,
  initialTotal,
  initialFilters,
  places,
  serverNow,
  initialError = false,
  citiesError = false,
}: {
  initialTrips: FeedTrip[];
  initialCursor: string | null;
  initialTotal?: number;
  initialFilters: FeedFilters;
  places: FeedPlace[];
  serverNow: string;
  initialError?: boolean;
  citiesError?: boolean;
}) {
  const t = useTranslations("feed");
  const [state, dispatch] = useReducer(
    feedReducer,
    undefined,
    (): FeedState => ({
      trips: initialTrips,
      pageCursor: null,
      prevCursors: [],
      nextCursor: initialCursor,
      size: DEFAULT_PAGE_SIZE,
      gen: 0,
      city: initialFilters.city,
      country: initialFilters.country,
      month: initialFilters.month,
      total: initialTotal,
      since: serverNow,
      error: initialError,
    }),
  );
  const [newIds, setNewIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [settledGen, setSettledGen] = useState(initialError ? -1 : 0); // generation whose page has arrived

  const rootRef = useRef<HTMLDivElement>(null);
  const inFlight = useRef<number | null>(null); // generation of the request in flight
  const currentGen = useRef(0);
  const citiesPending = useRef(initialError || citiesError); // the city list is empty when its first load failed
  const [placeList, setPlaceList] = useState(places);
  // The query string this component last wrote; any other URL change (a link to `/#trips`, back/forward) is external.
  const writtenSearch = useRef(filtersToSearch(initialFilters));
  const urlSearch = filtersToSearch(parseFilters(Object.fromEntries(useSearchParams())));

  const { gen, city, country, month, pageCursor, size, error } = state;
  const filters: FeedFilters = { country, city, month };
  const filtered = hasFilters(filters);
  usePublishFeedCounter({ filtered, total: state.total });

  const loadCities = useCallback(async () => {
    if (!citiesPending.current) return;
    citiesPending.current = false;
    const citiesRes = await clientFetch<{ places?: FeedPlace[] }>("/api/feed/cities");
    if (citiesRes.ok) setPlaceList(citiesRes.places ?? []);
    else citiesPending.current = true;
  }, []);

  const loadPage = useCallback(async () => {
    if (inFlight.current === gen) return;
    inFlight.current = gen;
    setLoading(true);
    const res = await clientFetch<FeedPage>(
      `/api/feed?${feedQuery({ city, country, month, cursor: pageCursor ?? undefined, size })}`,
    );
    if (inFlight.current === gen) {
      inFlight.current = null;
      setLoading(false);
    }
    if (!res.ok) {
      dispatch({ type: "failed", gen });
      return;
    }
    dispatch({ type: "pageLoaded", gen, page: { trips: res.trips, nextCursor: res.nextCursor, now: res.now, total: res.total } });
    if (currentGen.current === gen) setSettledGen(gen);
    await loadCities();
  }, [gen, city, country, month, pageCursor, size, loadCities]);

  useEffect(() => {
    currentGen.current = gen;
  }, [gen]);

  // The first page comes from the server render; every later generation (and a failed first load) is fetched here.
  const skipFirstLoad = useRef(!initialError);
  useEffect(() => {
    if (skipFirstLoad.current) {
      skipFirstLoad.current = false;
      return;
    }
    void loadPage();
  }, [loadPage]);

  // Coming back from a trip page: reopen the page, filter and size the visitor left.
  useEffect(() => {
    let raw: string | null = null;
    try {
      raw = sessionStorage.getItem(FEED_RESTORE_KEY);
      sessionStorage.removeItem(FEED_RESTORE_KEY);
    } catch {
      return;
    }
    const snapshot = parseSnapshot(raw, Date.now());
    if (!snapshot) return;
    const urlFilters = { city: initialFilters.city, country: initialFilters.country, month: initialFilters.month };
    const same = sameFilters(snapshot, urlFilters);
    // Filters in the URL win (a shared or edited link); the trip page's plain `/#trips` link brings the snapshot's back.
    if (!same && hasFilters(urlFilters)) return;
    if (same && snapshot.pageCursor === null && snapshot.size === DEFAULT_PAGE_SIZE) return;
    dispatch({ type: "restore", snapshot });
    if (!same) {
      writtenSearch.current = filtersToSearch(snapshot);
      writeFiltersToUrl(writtenSearch.current);
    }
  }, [initialFilters.city, initialFilters.country, initialFilters.month]);

  // The URL changed from outside (a soft navigation to `/#trips`, back/forward): follow it.
  useEffect(() => {
    if (urlSearch === writtenSearch.current) return;
    writtenSearch.current = urlSearch;
    const next = parseFilters(Object.fromEntries(new URLSearchParams(urlSearch)));
    dispatch({ type: "reset", city: next.city, country: next.country, month: next.month });
  }, [urlSearch]);

  function rememberFeed() {
    try {
      sessionStorage.setItem(FEED_RESTORE_KEY, JSON.stringify(snapshotOf(state, Date.now())));
    } catch {
      // storage unavailable: the feed simply starts on page 1 next time
    }
  }

  useEffect(() => {
    if (!citiesError || initialError) return;
    citiesPending.current = false;
    void clientFetch<{ places?: FeedPlace[] }>("/api/feed/cities").then((res) => {
      if (res.ok) setPlaceList(res.places ?? []);
      else citiesPending.current = true;
    });
  }, [citiesError, initialError]);

  async function refresh() {
    const startGen = state.gen;
    setRefreshing(true);
    try {
      const res = await clientFetch<{ trips: FeedTrip[]; now: string }>(
        `/api/feed/since?${feedQuery({ since: state.since, city, country, month })}`,
      );
      if (!res.ok) throw new Error(res.error);
      if (startGen !== currentGen.current) return; // the filter changed while refreshing
      const added = res.trips;
      dispatch({ type: "toFirstPage" });
      if (added.length === 0) {
        toast.info(t("upToDate"));
        return;
      }
      setNewIds(new Set(added.map((trip) => trip.id)));
      toast.success(t("newTrips", { count: added.length }));
    } catch {
      toast.error(t("error"));
    } finally {
      setRefreshing(false);
    }
  }

  function changeFilters(next: FeedFilters) {
    setNewIds(new Set());
    dispatch({ type: "reset", city: next.city, country: next.country, month: next.month });
    writtenSearch.current = filtersToSearch(next);
    writeFiltersToUrl(writtenSearch.current);
  }

  function turn(action: "next" | "prev") {
    dispatch({ type: action });
    rootRef.current?.scrollIntoView({ block: "start" });
  }

  const empty = settledGen === gen && state.trips.length === 0 && !error;
  const hasPrev = state.prevCursors.length > 0;
  const hasNext = state.nextCursor !== null;

  return (
    <div ref={rootRef} className="scroll-mt-4 space-y-6">
      <FeedFiltersBar places={placeList} filters={filters} onChange={changeFilters}>
        <Button variant="outline" data-track="feed-refresh" onClick={refresh} disabled={refreshing} className="h-11 rounded-full px-5">
          <RefreshCw className={refreshing ? "animate-spin" : ""} /> {t("refresh")}
        </Button>
      </FeedFiltersBar>

      {empty && (
        <div className="rounded-[1.5rem] border border-dashed bg-muted/60 p-10 text-center text-muted-foreground">
          <MapPinned className="mx-auto mb-3 size-8 text-primary" />
          {filtered ? (
            <>
              <p>{t("emptyFiltered")}</p>
              <Button variant="outline" data-track="feed-reset" className="mt-4 rounded-full" onClick={() => changeFilters({})}>
                {t("resetFilters")}
              </Button>
            </>
          ) : (
            t("empty")
          )}
        </div>
      )}

      {state.trips.length > 0 && (
        <div className="space-y-4">
          {state.trips.map((trip) => (
            <FeedTripCard
              key={trip.id}
              trip={trip}
              isNew={newIds.has(trip.id)}
              href={`/trips/${trip.id}`}
              onOpen={rememberFeed}
              action={<JoinAction trip={trip} onPatched={(patch) => dispatch({ type: "tripPatched", id: trip.id, patch })} />}
            />
          ))}
        </div>
      )}

      <div aria-live="polite" className="min-h-6 text-center text-sm text-muted-foreground">
        {loading && (
          <span className="inline-flex items-center gap-2">
            <Loader2 className="size-4 animate-spin text-primary" /> {t("loading")}
          </span>
        )}
      </div>

      {error && (
        <div role="alert" className="flex flex-col items-center gap-3 rounded-[1.5rem] bg-muted p-8 text-center">
          <p className="text-sm text-muted-foreground">{t("error")}</p>
          <Button data-track="feed-retry" onClick={() => void loadPage()} disabled={loading}>
            {t("retry")}
          </Button>
        </div>
      )}

      {(state.trips.length > 0 || hasPrev || loading) && (
        <ListPagination
          size={size}
          hasPrev={hasPrev}
          hasNext={hasNext}
          onPrev={() => turn("prev")}
          onNext={() => turn("next")}
          onSizeChange={(s) => dispatch({ type: "sizeChanged", size: s })}
          busy={loading || refreshing}
        />
      )}
    </div>
  );
}
