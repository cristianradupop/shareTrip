// k6 load test for TripTogether (specs/load-test-72k/test-plan.md, section 5).
// Runs the five user types against the local production build: server-admin (pages + /api rewrite) on BASE.
//
//   k6 run load/scenarios.js                         # PROFILE=smoke: 1 user per scenario, 1 iteration
//   k6 run -e PROFILE=base  load/scenarios.js        # 0 -> 300 users in 5 min, hold 15 min
//   k6 run -e PROFILE=spike load/scenarios.js        # 300 users in 30 s, hold 3 min
//   k6 run -e PROFILE=base -e SCALE=0.2 load/scenarios.js   # same shape with 60 users
//   k6 run -e SCENARIOS=joiner,chat load/scenarios.js        # only these scenarios (default: all)
//
// Needs load/sessions.json (server-app/scripts/seed-load.ts) and load/fixtures/photo-*.jpg.
// Results: load/results/<profile>-<timestamp>.json (summary) plus the console summary.
import http from "k6/http";
import exec from "k6/execution";
import { check, group, sleep } from "k6";
import { SharedArray } from "k6/data";

const BASE = __ENV.BASE || "http://localhost:3000";
const PROFILE = __ENV.PROFILE || "smoke";
const SCALE = Number(__ENV.SCALE || 1);

const sessions = new SharedArray("sessions", () => JSON.parse(open("./sessions.json")));
const photos = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => open(`./fixtures/photo-${i}.jpg`, "b"));

// Share of the 300 users per scenario (plan: 35 / 30 / 20 / 5 / 10 %).
const SPLIT = { anonymous: 105, joiner: 90, organizer: 60, upload: 15, chat: 30 };

function stages(target) {
  if (PROFILE === "spike") return [{ duration: "30s", target }, { duration: "3m", target }, { duration: "30s", target: 0 }];
  if (PROFILE === "soak") return [{ duration: "5m", target }, { duration: "60m", target }, { duration: "1m", target: 0 }];
  return [{ duration: "5m", target }, { duration: "15m", target }, { duration: "1m", target: 0 }];
}

function scenario(fn) {
  const target = Math.max(1, Math.round(SPLIT[fn] * (PROFILE === "soak" ? 0.5 : 1) * SCALE));
  if (PROFILE === "smoke") return { executor: "per-vu-iterations", vus: 1, iterations: 1, exec: fn, maxDuration: "3m" };
  return { executor: "ramping-vus", startVUs: 0, stages: stages(target), exec: fn, gracefulRampDown: "30s" };
}

// Every request name gets its own sub-metric (k6 only splits tags that appear in thresholds).
const NAMES = [
  "page /", "GET /api/feed", "GET /api/feed/cities", "GET /api/feed?cursor", "GET /api/feed?city",
  "page /joiner", "page /joiner/trips", "page /joiner/requests", "GET /api/joiner/trips?list=requests&limit", "GET /api/joiner/trips?list=trips", "page /joiner/trips/[id]",
  "GET /api/feed (signed in)", "POST /api/trips/[id]/request",
  "page /organizer", "GET /api/organizer/trips", "GET /api/organizer/trips/[id]/requests", "PATCH /api/organizer/trips/[id]/requests/[userId]",
  "POST /api/trips (photo)", "PATCH /api/trips/[id] (photo)",
  "GET /api/conversations", "page /joiner/messages", "GET /api/conversations/[id]/messages?after", "GET /api/conversations (poll)",
  "POST /api/conversations/[id]/messages", "POST /api/conversations/[id]/read",
];
const perName = Object.fromEntries(NAMES.map((n) => [`http_req_duration{name:${n}}`, ["max>=0"]]));

// SCENARIOS=joiner,chat runs only those scenarios; unset runs all.
const wanted = (__ENV.SCENARIOS || "").split(",").map((s) => s.trim()).filter(Boolean);
const allScenarios = {
  anonymous: scenario("anonymous"),
  joiner: scenario("joiner"),
  organizer: scenario("organizer"),
  upload: scenario("upload"),
  chat: scenario("chat"),
};
const unknown = wanted.filter((s) => !(s in allScenarios));
if (unknown.length) throw new Error(`Unknown SCENARIOS: ${unknown.join(", ")}`);

export const options = {
  scenarios: wanted.length ? Object.fromEntries(Object.entries(allScenarios).filter(([n]) => wanted.includes(n))) : allScenarios,
  thresholds: {
    http_req_failed: ["rate<0.01"],
    "http_req_duration{kind:api}": ["p(95)<300"],
    "http_req_duration{kind:page}": ["p(95)<800"],
    "http_req_duration{kind:upload}": ["p(95)<1500"],
    ...perName,
  },
  summaryTrendStats: ["avg", "min", "med", "p(90)", "p(95)", "p(99)", "max", "count"],
  discardResponseBodies: false,
};

// ---------- helpers ----------
const think = (min = 5, max = 15) => sleep(PROFILE === "smoke" ? 0.2 : min + Math.random() * (max - min));
const pick = (a) => a[Math.floor(Math.random() * a.length)];
// Each virtual user acts as one seeded user; different scenarios get different users where possible.
const me = () => sessions[(exec.vu.idInTest - 1) % sessions.length];
const auth = (extra = {}) => ({ Cookie: me().cookie, ...extra });
const OK_SOFT = http.expectedStatuses(200, 400, 403, 404, 409);

function get(path, name, kind, headers, expected) {
  const res = http.get(`${BASE}${path}`, { headers, tags: { name, kind }, responseCallback: expected, redirects: 0 });
  check(res, { [`${name} ok`]: (r) => r.status === 200 || (expected !== undefined && r.status < 500) });
  return res;
}
const json = (res) => { try { return res.json(); } catch { return null; } };

function tripForm(photo) {
  const d = new Date(Date.now() + (30 + Math.floor(Math.random() * 300)) * 86_400_000);
  const ret = new Date(d.getTime() + 4 * 86_400_000);
  return {
    destinationCity: pick(["Paris", "Rome", "Lisbon", "Brasov", "Vienna", "Krakow"]),
    destinationCountry: "Europe",
    departureDate: d.toISOString().slice(0, 10),
    returnDate: ret.toISOString().slice(0, 10),
    maxTravelers: "6",
    gender: "mixed",
    budgetEstimate: "450",
    currency: "EUR",
    transport: "plane",
    theme: "Load test trip: museums, food and long walks.",
    photo: http.file(photo, "cover.jpg", "image/jpeg"),
  };
}

// ---------- S1: anonymous visitor ----------
export function anonymous() {
  group("S1 anonymous", () => {
    get("/", "page /", "page");
    const feed = json(get("/api/feed", "GET /api/feed", "api"));
    const cities = json(get("/api/feed/cities", "GET /api/feed/cities", "api"));
    think(3, 8);
    let cursor = feed && feed.nextCursor;
    for (let i = 0; i < 4 && cursor; i++) {
      const page = json(get(`/api/feed?cursor=${encodeURIComponent(cursor)}`, "GET /api/feed?cursor", "api"));
      cursor = page && page.nextCursor;
      think(2, 6);
    }
    if (cities && cities.cities && cities.cities.length) {
      get(`/api/feed?city=${encodeURIComponent(pick(cities.cities))}`, "GET /api/feed?city", "api");
    }
  });
  think();
}

// ---------- S2: joiner ----------
export function joiner() {
  group("S2 joiner", () => {
    get("/joiner", "page /joiner", "page", auth());
    think(3, 8);
    get("/joiner/trips", "page /joiner/trips", "page", auth());
    get("/joiner/requests", "page /joiner/requests", "page", auth());
    const reqs = json(get("/api/joiner/trips?list=requests&limit=50", "GET /api/joiner/trips?list=requests&limit", "api", auth()));
    const trips = json(get("/api/joiner/trips?list=trips&size=50", "GET /api/joiner/trips?list=trips", "api", auth()));
    check(reqs || {}, { "joiner requests rows <= 50": (d) => Array.isArray(d.requests) && d.requests.length <= 50 });
    check(trips || {}, { "joiner trips rows <= 50": (d) => Array.isArray(d.trips) && d.trips.length <= 50 });
    const ids = [...((reqs && reqs.requests) || []).map((r) => r.tripId), ...((trips && trips.trips) || []).map((t) => t.id)];
    if (ids.length) get(`/joiner/trips/${pick(ids)}`, "page /joiner/trips/[id]", "page", auth());
    think(3, 8);
    const feed = json(get("/api/feed", "GET /api/feed (signed in)", "api", auth()));
    const open = feed ? feed.trips.filter((t) => t.viewerState === "join") : [];
    if (open.length) {
      const res = http.post(`${BASE}/api/trips/${pick(open).id}/request`, null, {
        headers: auth({ Origin: BASE }), tags: { name: "POST /api/trips/[id]/request", kind: "api" }, responseCallback: OK_SOFT,
      });
      check(res, { "join request answered": (r) => r.status < 500 });
    }
  });
  think();
}

// ---------- S3: organizer ----------
export function organizer() {
  group("S3 organizer", () => {
    get("/organizer", "page /organizer", "page", auth());
    const data = json(get("/api/organizer/trips", "GET /api/organizer/trips", "api", auth()));
    think(3, 8);
    const withPending = data ? data.trips.filter((t) => t.pending > 0) : [];
    if (withPending.length) {
      const trip = pick(withPending);
      const people = json(get(`/api/organizer/trips/${trip.id}/requests`, "GET /api/organizer/trips/[id]/requests", "api", auth()));
      if (people && people.pending && people.pending.length) {
        const res = http.patch(
          `${BASE}/api/organizer/trips/${trip.id}/requests/${people.pending[0].userId}`,
          JSON.stringify({ action: Math.random() < 0.7 ? "approve" : "decline" }),
          { headers: auth({ Origin: BASE, "Content-Type": "application/json" }), tags: { name: "PATCH /api/organizer/trips/[id]/requests/[userId]", kind: "api" }, responseCallback: OK_SOFT },
        );
        check(res, { "decision answered": (r) => r.status < 500 });
      }
    }
  });
  think();
}

// ---------- S4: create a trip with an own photo, then replace the photo ----------
export function upload() {
  group("S4 upload", () => {
    const created = http.post(`${BASE}/api/trips`, tripForm(pick(photos)), {
      headers: auth({ Origin: BASE }), tags: { name: "POST /api/trips (photo)", kind: "upload" },
    });
    check(created, { "trip created": (r) => r.status === 200 });
    const body = json(created);
    think(5, 15);
    if (body && body.id) {
      const edited = http.patch(`${BASE}/api/trips/${body.id}`, tripForm(pick(photos)), {
        headers: auth({ Origin: BASE }), tags: { name: "PATCH /api/trips/[id] (photo)", kind: "upload" },
      });
      check(edited, { "trip edited": (r) => r.status === 200 });
    }
  });
  think(20, 60);
}

// ---------- S5: chat open, polling every 5 s, a message about once a minute ----------
export function chat() {
  group("S5 chat", () => {
    const inbox = json(get("/api/conversations", "GET /api/conversations", "api", auth()));
    const convs = inbox ? inbox.conversations.filter((c) => c.canPost) : [];
    if (!convs.length) { think(); return; }
    const conv = pick(convs);
    get(`/joiner/messages?c=${conv.id}`, "page /joiner/messages", "page", auth());
    let after = new Date(Date.now() - 60_000).toISOString();
    const polls = PROFILE === "smoke" ? 2 : 12;
    for (let i = 0; i < polls; i++) {
      sleep(PROFILE === "smoke" ? 0.2 : 5);
      const page = json(get(`/api/conversations/${conv.id}/messages?after=${encodeURIComponent(after)}`, "GET /api/conversations/[id]/messages?after", "api", auth()));
      if (page && page.messages && page.messages.length) after = new Date(Date.parse(page.messages[page.messages.length - 1].createdAt) - 10_000).toISOString();
      if (i % 3 === 2) get("/api/conversations", "GET /api/conversations (poll)", "api", auth());
      if (i === polls - 1) {
        const res = http.post(`${BASE}/api/conversations/${conv.id}/messages`, JSON.stringify({ body: "Load test message: see you at the airport!" }), {
          headers: auth({ Origin: BASE, "Content-Type": "application/json" }), tags: { name: "POST /api/conversations/[id]/messages", kind: "api" }, responseCallback: OK_SOFT,
        });
        check(res, { "message answered": (r) => r.status < 500 });
      }
    }
    http.post(`${BASE}/api/conversations/${conv.id}/read`, "{}", {
      headers: auth({ Origin: BASE, "Content-Type": "application/json" }), tags: { name: "POST /api/conversations/[id]/read", kind: "api" }, responseCallback: OK_SOFT,
    });
  });
}

export function handleSummary(data) {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const rows = Object.entries(data.metrics)
    .filter(([k]) => k.startsWith("http_req_duration{name:"))
    .map(([k, m]) => `${k.slice(23, -1).padEnd(55)} p50 ${(m.values.med ?? 0).toFixed(0).padStart(6)} ms  p95 ${(m.values["p(95)"] ?? 0).toFixed(0).padStart(6)} ms  p99 ${(m.values["p(99)"] ?? 0).toFixed(0).padStart(6)} ms  n ${m.values.count}`)
    .sort();
  return {
    [`results/${PROFILE}-${stamp}.json`]: JSON.stringify(data, null, 1),
    stdout: `\nPer endpoint (${PROFILE}, scale ${SCALE}):\n${rows.join("\n")}\n` +
      `\nFailed requests: ${(data.metrics.http_req_failed.values.rate * 100).toFixed(2)}%  ·  requests: ${data.metrics.http_reqs.values.count}\n`,
  };
}
