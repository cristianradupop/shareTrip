import { describe, expect, it } from "vitest";
import type { FeedTrip, OrganizerTrip } from "server-app/shared";
import { feedTripToOrganizerTrip, returnDateError, photoFileError, toTripFormData, toTripFormValues } from "./trip-form";

const trip: OrganizerTrip = {
  id: "t1",
  organizerId: "u1",
  destinationCity: "Mirissa",
  destinationCountry: "Sri Lanka",
  departureDate: "2027-03-05",
  returnDate: "2027-03-12",
  budgetEstimate: "1200.00",
  currency: "EUR",
  transport: "plane",
  gender: "mixed",
  theme: "Whales, beaches and surf.",
  maxTravelers: 6,
  status: "active",
  createdAt: "2026-11-01T10:00:00.000Z",
  joined: 2,
  pending: 0,
  photoUrl: null,
  accommodationType: null,
  accommodationStars: null,
  accommodationRoomType: null,
  accommodationFacilities: [],
  accommodationLocation: null,
  accommodationLink: null,
};

const fullAcc: Partial<OrganizerTrip> = {
  accommodationType: "hotel",
  accommodationStars: 4,
  accommodationRoomType: "double",
  accommodationFacilities: ["wifi", "pool"],
  accommodationLocation: "Rua Augusta 1",
  accommodationLink: "https://example.com/h",
};

describe("toTripFormValues", () => {
  it("maps null accommodation columns to empty strings and no facilities", () => {
    expect(toTripFormValues(trip)).toMatchObject({
      accommodationType: "",
      accommodationStars: "",
      accommodationRoomType: "",
      accommodationFacilities: [],
      accommodationLocation: "",
      accommodationLink: "",
    });
  });

  it("maps a full accommodation to the form values, stars as a string", () => {
    expect(toTripFormValues({ ...trip, ...fullAcc })).toMatchObject({
      accommodationType: "hotel",
      accommodationStars: "4",
      accommodationRoomType: "double",
      accommodationFacilities: ["wifi", "pool"],
      accommodationLocation: "Rua Augusta 1",
      accommodationLink: "https://example.com/h",
    });
  });

  it("maps every form field and keeps budget and currency strings", () => {
    const v = toTripFormValues(trip);
    expect(v).toMatchObject({
      destinationCity: "Mirissa",
      destinationCountry: "Sri Lanka",
      departureDate: "2027-03-05",
      returnDate: "2027-03-12",
      budgetEstimate: "1200.00",
      currency: "EUR",
      transport: "plane",
      gender: "mixed",
      theme: "Whales, beaches and surf.",
    });
    expect(Number(v.maxTravelers)).toBe(6);
  });

  it("maps a null return date to an empty string", () => {
    expect(toTripFormValues({ ...trip, returnDate: null }).returnDate).toBe("");
  });

  it("does not leak non-form fields", () => {
    expect(Object.keys(toTripFormValues(trip))).not.toEqual(expect.arrayContaining(["id", "organizerId", "status"]));
  });
});

describe("toTripFormData", () => {
  const TRIP_FIELDS = [
    "destinationCity",
    "destinationCountry",
    "departureDate",
    "returnDate",
    "maxTravelers",
    "gender",
    "budgetEstimate",
    "currency",
    "transport",
    "theme",
  ];
  const values = toTripFormValues(trip);
  const jpg = new File([new Uint8Array([0xff, 0xd8, 0xff])], "c.jpg", { type: "image/jpeg" });

  const ACCOMMODATION_KEYS = [
    "accommodationType",
    "accommodationStars",
    "accommodationRoomType",
    "accommodationLocation",
    "accommodationLink",
  ];

  it("contains every trip field as a string", () => {
    const f = toTripFormData(values, null);
    for (const k of [...TRIP_FIELDS, ...ACCOMMODATION_KEYS]) expect(typeof f.get(k)).toBe("string");
    expect(f.get("destinationCity")).toBe("Mirissa");
    expect(f.get("maxTravelers")).toBe("6");
    expect(f.get("budgetEstimate")).toBe("1200.00");
  });

  it("sends an empty string when returnDate is undefined", () => {
    const f = toTripFormData({ ...values, returnDate: undefined }, null);
    expect(f.get("returnDate")).toBe("");
  });

  it("adds photo only when one is given", () => {
    expect(toTripFormData(values, null).has("photo")).toBe(false);
    const f = toTripFormData(values, jpg);
    expect(f.get("photo")).toBeInstanceOf(File);
  });

  it("carries no field besides the trip fields, accommodation fields and photo", () => {
    expect([...new Set(toTripFormData(values, jpg).keys())].sort()).toEqual([...TRIP_FIELDS, ...ACCOMMODATION_KEYS, "photo"].sort());
  });

  it("repeats accommodationFacilities once per selected facility, not as a joined string", () => {
    const v = toTripFormValues({ ...trip, ...fullAcc });
    const f = toTripFormData(v, null);
    expect(f.getAll("accommodationFacilities")).toEqual(["wifi", "pool"]);
    expect(f.get("accommodationStars")).toBe("4");
  });

  it("sends no facility key when none is selected and empty strings for the other empty fields", () => {
    const f = toTripFormData(values, null);
    expect(f.getAll("accommodationFacilities")).toEqual([]);
    expect(f.get("accommodationType")).toBe("");
    expect(f.get("accommodationLink")).toBe("");
  });
});

describe("photoFileError", () => {
  it("returns null for a JPG or PNG up to 2 MB", () => {
    expect(photoFileError({ type: "image/jpeg", size: 1000 })).toBeNull();
    expect(photoFileError({ type: "image/png", size: 2 * 1024 * 1024 })).toBeNull();
  });

  it("returns a message for another type", () => {
    expect(photoFileError({ type: "image/gif", size: 1000 })).toEqual(expect.any(String));
    expect(photoFileError({ type: "", size: 1000 })).toEqual(expect.any(String));
  });

  it("returns a message for a file over 2 MB", () => {
    expect(photoFileError({ type: "image/jpeg", size: 2 * 1024 * 1024 + 1 })).toEqual(expect.any(String));
  });
});

describe("returnDateError", () => {
  it("gives the message when the return is before the departure", () => {
    expect(returnDateError("2027-03-05", "2027-03-04")).toBe("Return date can't be before the departure date");
  });

  it("is undefined for the same day, a later return, or an empty date", () => {
    expect(returnDateError("2027-03-05", "2027-03-05")).toBeUndefined();
    expect(returnDateError("2027-03-05", "2027-03-09")).toBeUndefined();
    expect(returnDateError("", "2027-03-04")).toBeUndefined();
    expect(returnDateError("2027-03-05", "")).toBeUndefined();
    expect(returnDateError(undefined, undefined)).toBeUndefined();
  });
});

describe("feedTripToOrganizerTrip", () => {
  const feed: FeedTrip = {
    id: "t1",
    city: "Mirissa",
    country: "Sri Lanka",
    departureDate: "2027-03-05",
    returnDate: "2027-03-12",
    budget: "1200.00",
    currency: "EUR",
    transport: "plane",
    gender: "mixed",
    theme: "Whales, beaches and surf.",
    maxTravelers: 6,
    status: "active",
    createdAt: "2026-11-01T10:00:00.000Z",
    joined: 2,
    organizerName: "Ana P.",
    organizerImage: null,
    organizerVerified: false,
    organizerId: "u1",
    organizerRating: { averageRating: null, count: 0 },
    photoUrl: null,
  };

  it("gives the edit form the same values as the organizer list does", () => {
    expect(toTripFormValues(feedTripToOrganizerTrip(feed))).toEqual(toTripFormValues(trip));
  });
  it("carries the accommodation of a public trip so editing does not wipe it", () => {
    const t = feedTripToOrganizerTrip({
      ...feed,
      accommodation: { type: "hotel", stars: 4, roomType: "double", facilities: ["wifi", "pool"], location: "Rua Augusta 1", link: "https://example.com/h" },
    });
    expect(t).toMatchObject(fullAcc);
    expect(toTripFormValues(t)).toEqual(toTripFormValues({ ...trip, ...fullAcc }));
  });
  it("gives empty accommodation when the feed trip has none", () => {
    expect(feedTripToOrganizerTrip(feed)).toMatchObject({
      accommodationType: null,
      accommodationStars: null,
      accommodationRoomType: null,
      accommodationFacilities: [],
      accommodationLocation: null,
      accommodationLink: null,
    });
  });
  it("keeps the id, the photo and the joined count (max travelers cannot go below it)", () => {
    const t = feedTripToOrganizerTrip({ ...feed, photoUrl: "https://x/trips/a.jpg" });
    expect(t).toMatchObject({ id: "t1", organizerId: "u1", photoUrl: "https://x/trips/a.jpg", joined: 2, status: "active" });
  });
});
