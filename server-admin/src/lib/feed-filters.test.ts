import { describe, expect, it } from "vitest";
import {
  canonical,
  citiesFor,
  countriesOf,
  filtersToSearch,
  hasFilters,
  isPastMonth,
  monthKey,
  monthLabel,
  monthName,
  monthYears,
  parseFilters,
  withCountry,
  type FeedPlace,
} from "./feed-filters";

const places: FeedPlace[] = [
  { city: "Rome", country: "Italy" },
  { city: "Milan", country: "Italy" },
  { city: "Lisbon", country: "Portugal" },
  { city: "Paris", country: "France" },
];

describe("parseFilters", () => {
  it("reads country, city and a valid month", () => {
    expect(parseFilters({ country: "Italy", city: "Rome", month: "2027-03" })).toEqual({
      country: "Italy",
      city: "Rome",
      month: "2027-03",
    });
  });

  it("drops an invalid month, blanks and over-long values, takes the first of repeats", () => {
    expect(parseFilters({ month: "2027-13", country: " ", city: "x".repeat(101) })).toEqual({
      country: undefined,
      city: undefined,
      month: undefined,
    });
    expect(parseFilters({ month: "March", city: ["Rome", "Milan"] })).toMatchObject({ city: "Rome", month: undefined });
  });
});

describe("filtersToSearch / hasFilters", () => {
  it("serialises only the set filters and escapes values", () => {
    expect(filtersToSearch({})).toBe("");
    expect(filtersToSearch({ country: "Italy", month: "2027-03" })).toBe("country=Italy&month=2027-03");
    expect(filtersToSearch({ city: "São Paulo & Co" })).toBe("city=S%C3%A3o+Paulo+%26+Co");
  });

  it("is active when any filter is set", () => {
    expect(hasFilters({})).toBe(false);
    expect(hasFilters({ month: "2027-03" })).toBe(true);
  });
});

describe("place scoping", () => {
  it("lists distinct sorted countries", () => {
    expect(countriesOf(places)).toEqual(["France", "Italy", "Portugal"]);
  });

  it("scopes cities to the country, or lists all", () => {
    expect(citiesFor(places, "Italy")).toEqual(["Milan", "Rome"]);
    expect(citiesFor(places, undefined)).toEqual(["Lisbon", "Milan", "Paris", "Rome"]);
  });

  it("drops a city that is not in the picked country and keeps one that is", () => {
    expect(withCountry({ city: "Rome", month: "2027-03" }, "France", places)).toEqual({
      country: "France",
      city: undefined,
      month: "2027-03",
    });
    expect(withCountry({ city: "Rome" }, "Italy", places).city).toBe("Rome");
    expect(withCountry({ city: "Rome", country: "Italy" }, undefined, places)).toEqual({ country: undefined, city: "Rome" });
  });
});

describe("months", () => {
  it("builds the YYYY-MM key", () => {
    expect(monthKey(2027, 0)).toBe("2027-01");
    expect(monthKey(2027, 11)).toBe("2027-12");
  });

  it("allows the current year to two years ahead", () => {
    expect(monthYears(2026)).toEqual({ min: 2026, max: 2028 });
  });

  it("treats months before the current one as past, the current month as not past", () => {
    const now = new Date(2026, 11, 8); // 8 Dec 2026
    expect(isPastMonth(2026, 0, now)).toBe(true); // Jan 2026
    expect(isPastMonth(2026, 10, now)).toBe(true); // Nov 2026
    expect(isPastMonth(2026, 11, now)).toBe(false); // Dec 2026: trips later this month still count
    expect(isPastMonth(2027, 0, now)).toBe(false);
    expect(isPastMonth(2025, 11, now)).toBe(true);
  });

  it("names months with Intl in the given locale", () => {
    expect(monthName("en-US", 2)).toBe("Mar");
    expect(monthName("de-DE", 2).startsWith("M")).toBe(true);
    expect(monthLabel("en-US", "2027-03")).toBe("Mar 2027");
    expect(monthLabel("en-US", "bad")).toBe("bad");
  });
});

describe("case-insensitive places (the server matches case-insensitively)", () => {
  it("scopes cities and keeps a city for a lower-case country", () => {
    expect(citiesFor(places, "italy")).toEqual(["Milan", "Rome"]);
    expect(withCountry({ city: "rome" }, "italy", places).city).toBe("rome");
  });

  it("canonical returns the list's spelling, or the value when unknown", () => {
    expect(canonical(["Italy", "France"], "italy")).toBe("Italy");
    expect(canonical(["Italy"], "Spain")).toBe("Spain");
    expect(canonical(["Italy"], undefined)).toBeUndefined();
  });
});
