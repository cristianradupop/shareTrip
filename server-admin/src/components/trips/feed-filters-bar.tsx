"use client";

import { Popover } from "@base-ui/react/popover";
import { CalendarDays, ChevronLeft, ChevronRight, Globe2, MapPin, Search, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useMemo, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { INTL_LOCALE, type Locale } from "@/i18n/config";
import {
  canonical,
  citiesFor,
  countriesOf,
  hasFilters,
  isPastMonth,
  monthKey,
  monthLabel,
  monthName,
  monthYears,
  parseMonth,
  withCountry,
  type FeedFilters,
  type FeedPlace,
} from "@/lib/feed-filters";
import { countryName } from "@/lib/country-name";
import { cn } from "@/lib/utils";

const ALL = "__all__";
const SEARCH_FROM = 10; // a search box inside the city list when there are more cities than this
const TRIGGER = "h-11 max-w-full rounded-full bg-muted px-4";

function MonthPicker({ month, onChange }: { month: string | undefined; onChange: (month: string | undefined) => void }) {
  const t = useTranslations("feed");
  const intl = INTL_LOCALE[useLocale() as Locale];
  const [open, setOpen] = useState(false);
  const selected = parseMonth(month);
  const currentYear = new Date().getFullYear();
  const { min: lo, max } = monthYears(currentYear);
  const hi = Math.max(max, selected?.year ?? max);
  // A shared link may hold a past month: it still shows on the trigger, but the grid opens on the current year.
  const startYear = selected && selected.year >= lo ? selected.year : currentYear;
  const [year, setYear] = useState(startYear);

  function pick(value: string | undefined) {
    onChange(value);
    setOpen(false);
  }

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        if (next) setYear(startYear);
        setOpen(next);
      }}
    >
      <Popover.Trigger
        data-track="feed-month"
        aria-label={t("monthLabel")}
        className={cn(
          "inline-flex w-44 items-center gap-1.5 whitespace-nowrap text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
          TRIGGER,
        )}
      >
        <CalendarDays className="size-4 shrink-0" />
        <span className="line-clamp-1 flex-1 text-left">{month ? monthLabel(intl, month) : t("anyMonth")}</span>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner sideOffset={4} align="start" className="isolate z-50">
          <Popover.Popup className="w-64 max-w-[calc(100vw-1.5rem)] rounded-lg bg-popover p-3 text-popover-foreground shadow-md ring-1 ring-foreground/10 outline-none">
            <div className="mb-2 flex items-center justify-between">
              <Button
                variant="ghost"
                size="icon"
                data-track="feed-month-prev-year"
                aria-label={t("prevYear")}
                disabled={year <= lo}
                onClick={() => setYear(year - 1)}
              >
                <ChevronLeft />
              </Button>
              <span className="text-sm font-semibold">{year}</span>
              <Button
                variant="ghost"
                size="icon"
                data-track="feed-month-next-year"
                aria-label={t("nextYear")}
                disabled={year >= hi}
                onClick={() => setYear(year + 1)}
              >
                <ChevronRight />
              </Button>
            </div>
            <div className="grid grid-cols-3 gap-1">
              {Array.from({ length: 12 }, (_, i) => {
                const active = selected?.year === year && selected.monthIndex === i;
                return (
                  <Button
                    key={i}
                    variant={active ? "default" : "ghost"}
                    size="sm"
                    data-track={`feed-month-${i + 1}`}
                    aria-pressed={active}
                    disabled={isPastMonth(year, i)}
                    onClick={() => pick(monthKey(year, i))}
                  >
                    {monthName(intl, i)}
                  </Button>
                );
              })}
            </div>
            <Button variant="outline" size="sm" data-track="feed-month-all" className="mt-2 w-full" onClick={() => pick(undefined)}>
              {t("allMonths")}
            </Button>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

export function FeedFiltersBar({
  places,
  filters,
  onChange,
  children,
}: {
  places: FeedPlace[];
  filters: FeedFilters;
  onChange: (next: FeedFilters) => void;
  /** The Refresh button, shown at the right. */
  children?: ReactNode;
}) {
  const t = useTranslations("feed");
  const intlLocale = INTL_LOCALE[useLocale() as Locale];
  const [search, setSearch] = useState("");
  // Shared links may spell a place in any case (the server matches case-insensitively): show the list's spelling.
  const country = canonical(countriesOf(places), filters.country);
  const city = canonical(citiesFor(places, country), filters.city);

  const countryItems = useMemo(() => {
    const list = countriesOf(places);
    if (country && !list.includes(country)) list.push(country);
    const items = list
      .map((c) => ({ value: c, label: countryName(c, intlLocale) }))
      .sort((a, b) => a.label.localeCompare(b.label, intlLocale));
    return [{ value: ALL, label: t("allCountries") }, ...items];
  }, [places, country, t, intlLocale]);

  const cityList = useMemo(() => {
    const list = citiesFor(places, country);
    if (city && !list.includes(city)) list.push(city);
    return list;
  }, [places, country, city]);
  const cityItems = [{ value: ALL, label: t("allCities") }, ...cityList.map((c) => ({ value: c, label: c }))];
  const needle = search.trim().toLowerCase();
  const shownCities = needle ? cityItems.filter((c) => c.value === ALL || c.label.toLowerCase().includes(needle)) : cityItems;

  return (
    <div className="flex flex-wrap items-center gap-3">
      <Select
        items={countryItems}
        value={country ?? ALL}
        onValueChange={(v) => onChange(withCountry(filters, v && v !== ALL ? v : undefined, places))}
      >
        <SelectTrigger className={cn(TRIGGER, "w-44")} data-track="feed-country" aria-label={t("countryLabel")}>
          <Globe2 className="size-4" />
          <SelectValue />
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false}>
          {countryItems.map((c) => (
            <SelectItem key={c.value} value={c.value}>
              {c.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select
        items={cityItems}
        value={city ?? ALL}
        onValueChange={(v) => onChange({ ...filters, city: v && v !== ALL ? v : undefined })}
        onOpenChange={(open) => {
          if (!open) setSearch("");
        }}
      >
        <SelectTrigger className={cn(TRIGGER, "w-44")} data-track="feed-city" aria-label={t("filterLabel")}>
          <MapPin className="size-4" />
          <SelectValue />
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false}>
          {cityList.length > SEARCH_FROM && (
            <div className="sticky top-0 z-10 bg-popover p-1">
              <div className="relative">
                <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onKeyDown={(e) => e.stopPropagation()}
                  data-track="feed-city-search"
                  aria-label={t("searchCities")}
                  placeholder={t("searchCities")}
                  className="h-9 pl-9"
                />
              </div>
            </div>
          )}
          {shownCities.map((c) => (
            <SelectItem key={c.value} value={c.value}>
              {c.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <MonthPicker month={filters.month} onChange={(month) => onChange({ ...filters, month })} />

      <div className="ml-auto flex flex-wrap items-center gap-2">
        {hasFilters(filters) && (
          <Button variant="ghost" data-track="feed-clear" className="h-11 rounded-full px-4" onClick={() => onChange({})}>
            {t("clearFilters")} <X />
          </Button>
        )}
        {children}
      </div>
    </div>
  );
}
