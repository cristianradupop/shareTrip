import { describe, expect, it } from "vitest";
import type { FeedTrip } from "server-app/shared";
import en from "@/i18n/messages/en.json";
import { joinActionView } from "./join-action";
import { LABEL_KEYS } from "./join-action-labels";

const trip = (o: Record<string, unknown> = {}): FeedTrip =>
  ({
    id: "t1",
    city: "Lisbon",
    country: "Portugal",
    departureDate: "2027-03-05",
    returnDate: null,
    budget: "500",
    currency: "EUR",
    transport: "plane",
    gender: "mixed",
    theme: "x",
    maxTravelers: 4,
    createdAt: "2026-11-19T10:00:00.000Z",
    joined: 0,
    organizerName: "Ana P.",
    organizerImage: null,
    photoUrl: null,
    status: "active",
    ...o,
  }) as FeedTrip;

const views = [
  joinActionView(trip()),
  joinActionView(trip(), "/trips/t1"),
  joinActionView(trip({ status: "full" })),
  joinActionView(trip({ joined: 3 })),
  ...(["join", "requested", "joined", "declined", "full"] as const).map((viewerState) => joinActionView(trip({ viewerState }))),
  joinActionView(trip({ viewerState: "wrong_gender", gender: "female" })),
  joinActionView(trip({ viewerState: "wrong_gender", gender: "male" })),
];

describe("LABEL_KEYS", () => {
  it("has an entry for every label and reason joinActionView can return", () => {
    const texts = new Set<string>();
    for (const v of views) {
      texts.add(v.label);
      if (v.reason) texts.add(v.reason);
    }
    expect(texts.size).toBeGreaterThanOrEqual(8);
    for (const text of texts) expect(LABEL_KEYS, text).toHaveProperty([text]);
  });

  it("every value is an existing key under join. in en.json", () => {
    for (const key of Object.values(LABEL_KEYS)) expect(en.join, key).toHaveProperty([key]);
  });
});
