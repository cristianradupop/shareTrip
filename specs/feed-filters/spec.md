# Feed filters: country, city, month

Source: human brief + screenshot, 2026-12-03; approved at gate 1 with the recommended options.

## Behaviour

- Above the home feed: Country ("All countries"), City ("All cities", scoped to the chosen country; a search box inside the list when there are more than 10 cities), Month ("Any month" popover: 12 month buttons with locale names from `Intl.DateTimeFormat(INTL_LOCALE[locale], { month: "short" })`, ‹ year › switcher from the current year to +2, "All months" reset). Filters combine (AND). Picking a country clears a city that is not in it.
- A trip matches a month when its date range overlaps the month: `departure_date <= last day of month` and `coalesce(return_date, departure_date) >= first day of month`.
- Filtering happens on the server (the feed is cursor-paged): `GET /api/feed` and `GET /api/feed/since` accept `city`, `country` and `month` (`YYYY-MM`, validated; invalid → 400). The first page (no cursor) also returns `total`, the number of matching trips.
- `GET /api/feed/cities` keeps `cities: string[]` and adds `places: { city: string; country: string }[]` (distinct, active trips, same scope as today) for the dependent dropdowns.
- "Clear filters ×" appears next to Refresh when any filter is active; Refresh and the "new trips" check respect the active filters.
- Filters live in the URL (`?country=&city=&month=`, replace, no scroll jump) so they survive reload/back and can be shared.
- Sidebar counter: no filter → "N destinations" (distinct cities, as today); with filters → "N trips match" (`total`). 0 matches → empty state "No trips match your selected filters" + "Reset filters".
- Layout: controls left/center, Clear + Refresh right, wrapping on mobile; no overflow at 360px. Every control has a `data-track` (feed-country, feed-city, feed-city-search, feed-month, feed-month-prev-year, feed-month-next-year, feed-month-<n>, feed-month-all, feed-clear, feed-reset).
- New labels in all 7 message files; month names come from Intl (not stored).

## Constraints

- Public reads stay public; validation in the handler (zod), no raw SQL Date (learnings: ISO strings), correlated-subquery learning if any.
- Feed index `trips_feed_idx` stays usable (filters are extra WHERE conditions on the same ordered scan); verify the new SQL on the local DB.
- `server-app/src/shared` DB-free; types for the new response fields there.
- Learnings: data-track, keys-not-text in client state, ICU `#` rule, 360px.
