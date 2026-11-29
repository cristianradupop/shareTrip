// Load test (specs/load-test-72k): fills the local "tripshare_load" database with
// 300 users, 72,000 trips (240 each), ~216k memberships, ~100k join requests and
// ~7k group chats with ~144k messages, plus one ready session per user.
// Refuses to run anywhere but a local database named tripshare_load. WIPES that database first.
// Deterministic (seeded random), so two runs produce the same data.
// Run: pnpm exec tsx --env-file=.env.load scripts/seed-load.ts
// Needs ../load/photo-pool.json (scripts/load-photo-pool.ts). Writes ../load/sessions.json (gitignored).
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import postgres from "postgres";

const USERS = 300;
const TRIPS_PER_USER = 240;
const CHAT_SHARE = 0.1;
const MESSAGES_PER_CHAT = 20;
const PASSWORD = "Load-Test-Pass-123!";

// Small seeded PRNG (mulberry32): same data on every run.
let state = 20261129;
const rand = () => {
  state = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const int = (min: number, max: number) => min + Math.floor(rand() * (max - min + 1));
const pick = <T>(a: readonly T[]) => a[Math.floor(rand() * a.length)];

const CITIES: [string, string][] = [
  ["Paris", "France"], ["Lyon", "France"], ["Nice", "France"], ["Marseille", "France"], ["Bordeaux", "France"],
  ["Rome", "Italy"], ["Milan", "Italy"], ["Florence", "Italy"], ["Venice", "Italy"], ["Naples", "Italy"],
  ["Barcelona", "Spain"], ["Madrid", "Spain"], ["Seville", "Spain"], ["Valencia", "Spain"], ["Malaga", "Spain"],
  ["Lisbon", "Portugal"], ["Porto", "Portugal"], ["Faro", "Portugal"], ["Berlin", "Germany"], ["Munich", "Germany"],
  ["Hamburg", "Germany"], ["Cologne", "Germany"], ["Vienna", "Austria"], ["Salzburg", "Austria"], ["Innsbruck", "Austria"],
  ["Prague", "Czechia"], ["Brno", "Czechia"], ["Budapest", "Hungary"], ["Krakow", "Poland"], ["Warsaw", "Poland"],
  ["Gdansk", "Poland"], ["Amsterdam", "Netherlands"], ["Rotterdam", "Netherlands"], ["Brussels", "Belgium"], ["Bruges", "Belgium"],
  ["London", "United Kingdom"], ["Edinburgh", "United Kingdom"], ["Manchester", "United Kingdom"], ["Dublin", "Ireland"], ["Galway", "Ireland"],
  ["Copenhagen", "Denmark"], ["Stockholm", "Sweden"], ["Oslo", "Norway"], ["Bergen", "Norway"], ["Helsinki", "Finland"],
  ["Reykjavik", "Iceland"], ["Zurich", "Switzerland"], ["Geneva", "Switzerland"], ["Lucerne", "Switzerland"], ["Athens", "Greece"],
  ["Thessaloniki", "Greece"], ["Santorini", "Greece"], ["Crete", "Greece"], ["Istanbul", "Turkey"], ["Antalya", "Turkey"],
  ["Cappadocia", "Turkey"], ["Dubrovnik", "Croatia"], ["Split", "Croatia"], ["Zagreb", "Croatia"], ["Ljubljana", "Slovenia"],
  ["Belgrade", "Serbia"], ["Sofia", "Bulgaria"], ["Varna", "Bulgaria"], ["Bucharest", "Romania"], ["Cluj-Napoca", "Romania"],
  ["Brasov", "Romania"], ["Sibiu", "Romania"], ["Iasi", "Romania"], ["Timisoara", "Romania"], ["Constanta", "Romania"],
  ["Oradea", "Romania"], ["Sighisoara", "Romania"], ["Tallinn", "Estonia"], ["Riga", "Latvia"], ["Vilnius", "Lithuania"],
  ["Valletta", "Malta"], ["Marrakesh", "Morocco"], ["Cairo", "Egypt"], ["Dubai", "United Arab Emirates"], ["Tbilisi", "Georgia"],
  ["Yerevan", "Armenia"], ["Tokyo", "Japan"], ["Kyoto", "Japan"], ["Seoul", "South Korea"], ["Bangkok", "Thailand"],
  ["Bali", "Indonesia"], ["Singapore", "Singapore"], ["Hanoi", "Vietnam"], ["New York", "United States"], ["San Francisco", "United States"],
  ["Los Angeles", "United States"], ["Chicago", "United States"], ["Toronto", "Canada"], ["Vancouver", "Canada"], ["Mexico City", "Mexico"],
  ["Cancun", "Mexico"], ["Rio de Janeiro", "Brazil"], ["Buenos Aires", "Argentina"], ["Cape Town", "South Africa"], ["Sydney", "Australia"],
];
const FIRST_F = ["Ana", "Maria", "Ioana", "Elena", "Andreea", "Cristina", "Diana", "Laura", "Irina", "Raluca", "Bianca", "Alina"];
const FIRST_M = ["Andrei", "Alex", "Radu", "Vlad", "Mihai", "Stefan", "Bogdan", "Cosmin", "Dan", "Paul", "Tudor", "Victor"];
const LAST = ["Popescu", "Ionescu", "Dumitru", "Stan", "Marin", "Toma", "Georgescu", "Radu", "Munteanu", "Matei", "Constantin", "Florea"];
const THEMES = [
  "City break with museums, food markets and evening walks.",
  "Hiking weekend with mountain huts and sunrise views.",
  "Beach days, snorkelling and seafood dinners by the harbour.",
  "Road trip through small towns, wineries and viewpoints.",
  "Festival trip: concerts at night, sightseeing by day.",
  "Slow travel: cafes, bookshops and local neighbourhoods.",
];
const TRANSPORT = ["plane", "car", "bus", "train", "ship", "other"] as const;
const MESSAGES = [
  "Hi everyone! Looking forward to this trip.", "Has everyone booked their tickets?", "I found a nice place to stay near the centre.",
  "What time do we meet at the airport?", "Let's share the car costs.", "Anyone vegetarian? I'll plan the dinners.",
  "Weather looks great for those dates!", "I can bring a portable charger and a first aid kit.", "Shall we make a shared packing list?",
  "Flight booked, landing at 14:30.", "Let's do the walking tour on the first day.", "See you all soon!",
];

const iso = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86_400_000);

async function main() {
  if (process.env.LOAD_TEST !== "1") throw new Error("Refusing to run: use --env-file=.env.load (LOAD_TEST=1 missing)");
  const dbUrl = new URL(process.env.DIRECT_URL ?? "");
  if (!["localhost", "127.0.0.1", "::1"].includes(dbUrl.hostname) || dbUrl.pathname !== "/tripshare_load") {
    throw new Error("Refusing to run: DIRECT_URL must point at the local tripshare_load database");
  }
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("BETTER_AUTH_SECRET missing");
  const poolFile = "../load/photo-pool.json";
  if (!existsSync(poolFile)) throw new Error("Missing load/photo-pool.json: run scripts/load-photo-pool.ts first");
  const photos: { url: string }[] = JSON.parse(readFileSync(poolFile, "utf8"));
  if (photos.length === 0) throw new Error("Photo pool is empty");

  const sql = postgres(dbUrl.toString(), { max: 4, onnotice: () => {} });
  const [{ db }] = await sql`select current_database() as db`;
  if (db !== "tripshare_load") throw new Error(`Connected to ${db}, expected tripshare_load`);
  const t0 = Date.now();
  const insert = async (table: string, rows: Record<string, unknown>[], batch: number) => {
    for (let i = 0; i < rows.length; i += batch) await sql`insert into ${sql(table)} ${sql(rows.slice(i, i + batch))}`;
  };

  console.log("Wiping tripshare_load…");
  await sql`truncate table "user", audit_events, rate_limit, analytics_events cascade`;

  // Password hash with Better Auth's own hasher (same as createCredentialUser), computed once.
  const { auth } = await import("@/lib/auth");
  const passwordHash = await (await auth.$context).password.hash(PASSWORD);

  const now = new Date();
  const users = Array.from({ length: USERS }, (_, i) => {
    const female = i % 2 === 0;
    const firstName = pick(female ? FIRST_F : FIRST_M);
    const lastName = pick(LAST);
    const [city, country] = pick(CITIES);
    return {
      id: randomUUID(), name: `${firstName} ${lastName}`, email: `load${i}@load.test`, email_verified: false,
      image: photos[i % photos.length].url, created_at: addDays(now, -int(30, 400)), updated_at: now,
      username: `load${i}`, display_username: `load${i}`, role: "user", banned: false,
      first_name: firstName, last_name: lastName, phone: `+4070${String(1000000 + i).slice(-7)}`,
      address: `${city}, ${country}`, birth_date: iso(addDays(new Date("1985-01-01"), int(0, 6000))), gender: female ? "female" : "male",
    };
  });
  await insert("user", users, 500);
  await insert("account", users.map((u) => ({
    id: randomUUID(), account_id: u.id, provider_id: "credential", user_id: u.id, password: passwordHash, created_at: now, updated_at: now,
  })), 500);

  // One ready session per user, so the load test never goes through the sign-in rate limit.
  const sessions = users.map((u) => ({ id: randomUUID(), token: randomBytes(24).toString("base64url"), user_id: u.id, expires_at: addDays(now, 30), created_at: now, updated_at: now }));
  await insert("session", sessions, 500);
  const signed = (token: string) => encodeURIComponent(`${token}.${createHmac("sha256", secret).update(token).digest("base64")}`);
  writeFileSync("../load/sessions.json", JSON.stringify(sessions.map((s, i) => ({
    userId: s.user_id, username: users[i].username, gender: users[i].gender, cookie: `better-auth.session_token=${signed(s.token)}`,
  })), null, 1));
  console.log(`Users, accounts and sessions: ${USERS} · ${((Date.now() - t0) / 1000).toFixed(0)} s`);

  // Trips, memberships, requests, chats: built per organizer, written in batches.
  const females = users.filter((u) => u.gender === "female");
  const males = users.filter((u) => u.gender === "male");
  let tripCount = 0, memberCount = 0, requestCount = 0, chatCount = 0, messageCount = 0;
  for (const org of users) {
    const trips: Record<string, unknown>[] = [];
    const members: Record<string, unknown>[] = [];
    const requests: Record<string, unknown>[] = [];
    const conversations: Record<string, unknown>[] = [];
    const msgs: Record<string, unknown>[] = [];
    const reads: Record<string, unknown>[] = [];
    for (let k = 0; k < TRIPS_PER_USER; k++) {
      const id = randomUUID();
      const [city, country] = pick(CITIES);
      const createdAt = addDays(now, -int(0, 365) + rand());
      const departure = addDays(now, int(-120, 540));
      const maxTravelers = int(2, 10);
      const gender = rand() < 0.8 ? "mixed" : org.gender;
      const cancelled = rand() < 0.1;
      const candidates = (gender === "female" ? females : gender === "male" ? males : users).filter((u) => u.id !== org.id);
      const joined = new Set<string>();
      const target = Math.min(maxTravelers, int(0, 6));
      while (joined.size < target) joined.add(pick(candidates).id);
      for (const uid of joined) {
        const joinedAt = new Date(createdAt.getTime() + int(1, 20) * 3_600_000);
        members.push({ trip_id: id, user_id: uid, joined_at: joinedAt });
        if (rand() < 1 / 3) requests.push({ trip_id: id, user_id: uid, status: "approved", created_at: createdAt, decided_at: joinedAt });
      }
      for (const [share, status] of [[0.3, "pending"], [0.1, "declined"]] as const) {
        if (rand() >= share) continue;
        const u = pick(candidates);
        if (joined.has(u.id) || requests.some((r) => r.trip_id === id && r.user_id === u.id)) continue;
        requests.push({ trip_id: id, user_id: u.id, status, created_at: createdAt, decided_at: status === "declined" ? createdAt : null });
      }
      trips.push({
        id, organizer_id: org.id, destination_city: city, destination_country: country,
        departure_date: iso(departure), return_date: iso(addDays(departure, int(2, 14))), max_travelers: maxTravelers,
        gender, budget_estimate: String(int(150, 3000)), currency: "EUR", transport: pick(TRANSPORT), theme: pick(THEMES),
        status: cancelled ? "cancelled" : joined.size >= maxTravelers ? "full" : "active",
        created_at: createdAt, photo_url: photos[(tripCount + k) % photos.length].url,
      });
      if (!cancelled && joined.size > 0 && rand() < CHAT_SHARE) {
        const crew = [org.id, ...joined];
        conversations.push({ id, trip_id: id, joiner_id: null, created_at: createdAt });
        let at = createdAt.getTime() + 86_400_000;
        let readAt = at;
        for (let m = 0; m < MESSAGES_PER_CHAT; m++) {
          at += int(5, 600) * 60_000;
          msgs.push({ id: randomUUID(), conversation_id: id, sender_id: pick(crew), body: pick(MESSAGES), created_at: new Date(Math.min(at, now.getTime())) });
          if (m === 14) readAt = at;
        }
        reads.push({ conversation_id: id, user_id: org.id, last_read_at: new Date(Math.min(readAt, now.getTime())) });
        chatCount++;
        messageCount += MESSAGES_PER_CHAT;
      }
    }
    await insert("trips", trips, 2000);
    await insert("trip_members", members, 10000);
    await insert("trip_requests", requests, 8000);
    await insert("conversations", conversations, 10000);
    await insert("messages", msgs, 8000);
    await insert("conversation_reads", reads, 10000);
    tripCount += trips.length;
    memberCount += members.length;
    requestCount += requests.length;
    if (tripCount % 7200 === 0) console.log(`${tripCount} trips · ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  }

  console.log("ANALYZE…");
  await sql`analyze`;
  const [size] = await sql`select pg_size_pretty(pg_database_size('tripshare_load')) as size`;
  console.log(`Done in ${((Date.now() - t0) / 1000).toFixed(0)} s: ${USERS} users, ${tripCount} trips, ${memberCount} members, ${requestCount} requests, ${chatCount} chats, ${messageCount} messages · DB size ${size.size}`);
  console.log(`Password for every load user: ${PASSWORD} · sessions in load/sessions.json`);
  await sql.end();
  process.exit(0);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
