import { describe, expect, it } from "vitest";
import { accountGenderLabel, formatDateRange, formatDay, formatMonthYear, formatMoney, initials } from "./format";

describe("formatMonthYear", () => {
  it("formats month and year in UTC, so a late-evening UTC instant stays in its month", () => {
    expect(formatMonthYear("2026-03-31T23:30:00.000Z", "ro-RO")).toBe("martie 2026");
  });

  it("follows the locale", () => {
    expect(formatMonthYear("2026-03-15T12:00:00.000Z", "en-US")).toBe("March 2026");
  });
});

describe("accountGenderLabel", () => {
  it("labels the three genders and null", () => {
    expect(accountGenderLabel("unspecified")).toBe("Prefer not to say");
    expect(accountGenderLabel("female")).toBe("Female");
    expect(accountGenderLabel("male")).toBe("Male");
    expect(accountGenderLabel(null)).toBeNull();
  });
});

describe("formatDateRange", () => {
  it("shows a single date when there is no return or it equals departure", () => {
    expect(formatDateRange("2027-03-05")).toBe("Mar 5, 2027");
    expect(formatDateRange("2027-03-05", null)).toBe("Mar 5, 2027");
    expect(formatDateRange("2027-03-05", "2027-03-05")).toBe("Mar 5, 2027");
  });

  it("collapses month and year when they match", () => {
    expect(formatDateRange("2027-03-05", "2027-03-12")).toBe("Mar 5 – 12, 2027");
  });

  it("collapses only the year when months differ", () => {
    expect(formatDateRange("2027-03-28", "2027-04-04")).toBe("Mar 28 – Apr 4, 2027");
  });

  it("shows both years when the trip crosses new year", () => {
    expect(formatDateRange("2027-12-28", "2028-01-03")).toBe("Dec 28, 2027 – Jan 3, 2028");
  });

  it("does not shift the day across time zones (UTC formatting)", () => {
    expect(formatDateRange("2027-01-01")).toBe("Jan 1, 2027");
  });
});

describe("formatDay", () => {
  it("formats a date as 'Mon D, YYYY' in UTC", () => {
    expect(formatDay("2027-03-05")).toBe("Mar 5, 2027");
    expect(formatDay("2027-12-31")).toBe("Dec 31, 2027");
  });

  it("does not shift the day across time zones", () => {
    expect(formatDay("2027-01-01")).toBe("Jan 1, 2027");
    expect(formatDay("2027-01-01T00:00:00.000Z")).toBe("Jan 1, 2027");
  });
});

describe("formatMoney", () => {
  it("formats whole units without decimals", () => {
    expect(formatMoney("1250.40", "EUR")).toBe("€1,250");
    expect(formatMoney(800, "USD")).toBe("$800");
  });
});

describe("locale argument (de-DE)", () => {
  it("formatDay uses the German month name", () => {
    expect(formatDay("2027-03-05", "de-DE")).toContain("März");
    expect(formatDay("2027-03-05", "de-DE")).toContain("2027");
  });
  it("formatDateRange uses the German month name for single and ranged dates", () => {
    expect(formatDateRange("2027-03-05", null, "de-DE")).toContain("März");
    expect(formatDateRange("2027-03-05", "2027-03-12", "de-DE")).toContain("März");
    expect(formatDateRange("2027-03-05", "2027-03-12", "de-DE")).not.toContain("Mar 5");
  });
  it("formatDateRange does not shift the day (UTC) and keeps a plain space", () => {
    const out = formatDateRange("2027-01-01", null, "de-DE");
    expect(out).toContain("1");
    expect(out).not.toMatch(/[  ]/);
  });
  it("formatMoney uses German grouping and the trip's own currency", () => {
    expect(formatMoney("1250.40", "EUR", "de-DE").replace(/ /g, " ")).toBe("1.250 €");
  });
  it("the default stays en-US", () => {
    expect(formatDay("2027-03-05")).toBe("Mar 5, 2027");
    expect(formatMoney(800, "USD")).toBe("$800");
  });
});

describe("initials", () => {
  it("uppercases the first letters and tolerates empty names", () => {
    expect(initials("alex", "popescu")).toBe("AP");
    expect(initials("", "popescu")).toBe("P");
  });
});
