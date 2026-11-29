// Load test (specs/load-test-72k, step 5): runs the app's own data functions against tripshare_load,
// captures the exact SQL + parameters they send (by wrapping the postgres.js client), and prints
// EXPLAIN (ANALYZE, BUFFERS) for each statement: total time, planning time, and the plan.
// Run: pnpm exec tsx --conditions=react-server --env-file=.env.load scripts/load-explain.ts > ../load/results/explain.txt
import postgres from "postgres";

type Captured = { query: string; params: unknown[] };

async function main() {
  if (process.env.LOAD_TEST !== "1") throw new Error("Refusing to run: use --env-file=.env.load");
  const url = new URL(process.env.DIRECT_URL ?? "");
  if (url.pathname !== "/tripshare_load") throw new Error("DIRECT_URL must point at tripshare_load");

  // Importing the client creates globalThis.pgClient (non-production); wrap it to record every statement.
  await import("@/db/client");
  const client = (globalThis as unknown as { pgClient: postgres.Sql }).pgClient;
  const captured: Captured[] = [];
  const original = client.unsafe.bind(client);
  (client as unknown as { unsafe: typeof client.unsafe }).unsafe = ((query: string, params?: unknown[], opts?: unknown) => {
    captured.push({ query, params: (params ?? []) as unknown[] });
    return original(query, params as never, opts as never);
  }) as typeof client.unsafe;

  const trips = await import("@/data/trips");
  const requests = await import("@/data/requests");
  const chat = await import("@/data/chat");
  const { feedViewer, parseFeedCursor } = await import("@/lib/feed-params");

  const explainer = postgres(url.toString(), { max: 1, onnotice: () => {} });
  const [me] = await explainer`select id, gender from "user" where username = 'load0'`;
  const [conv] = await explainer`select c.id from conversations c join trip_members m on m.trip_id = c.trip_id where m.user_id = ${me.id} limit 1`;
  const [trip] = await explainer`select t.id from trips t join trip_requests r on r.trip_id = t.id where t.organizer_id = ${me.id} and r.status = 'pending' limit 1`;
  const today = new Date().toISOString().slice(0, 10);
  const viewer = feedViewer({ id: me.id, gender: me.gender });

  const [detailTrip] = await explainer`select trip_id as id from trip_requests where user_id = ${me.id} limit 1`;
  if (!detailTrip) throw new Error("load0 has no trip request to use for getJoinerTripDetail");

  const [ownTrip] = await explainer`select id from trips where organizer_id = ${me.id} limit 1`;
  if (!ownTrip) console.log("load0 owns no trip: skipping getOrganizerTripForEdit");

  const firstPage = await trips.getFeed({});
  const secondPage = await trips.getFeed({ cursor: parseFeedCursor(firstPage.nextCursor) ?? undefined });
  const since = new Date([...firstPage.trips, ...secondPage.trips][29]?.createdAt ?? Date.now() - 86_400_000);
  const cases: [string, () => Promise<unknown>][] = [
    ["getFeed (anonymous, page 1)", () => trips.getFeed({})],
    ["getFeed (anonymous, page 2 via cursor)", () => trips.getFeed({ cursor: parseFeedCursor(firstPage.nextCursor) ?? undefined })],
    ["getFeed (city filter)", () => trips.getFeed({ city: "Paris" })],
    ["getFeed (signed in: viewer columns)", () => trips.getFeed({ excludeOrganizerId: me.id, viewer })],
    ["getTripsSince (new-trips poll)", () => trips.getTripsSince(since, undefined)],
    ...(ownTrip
      ? [["getOrganizerTripForEdit (own trip)", () => trips.getOrganizerTripForEdit(ownTrip.id, me.id)] as [string, () => Promise<unknown>]]
      : []),
    ["getActiveCities", () => trips.getActiveCities({})],
    ["getJoinerTrips (upcoming, page 1)", () => trips.getJoinerTrips(me.id, { when: "upcoming", page: 1, limit: 12 })],
    ["getJoinerTrips (past, page 1)", () => trips.getJoinerTrips(me.id, { when: "past", page: 1, limit: 12 })],
    ["getJoinerTrips (upcoming, deep page 20)", () => trips.getJoinerTrips(me.id, { when: "upcoming", page: 20, limit: 12 })],
    ["getJoinerTripDetail (/joiner/trips/[id])", () => trips.getJoinerTripDetail(detailTrip.id, me.id)],
    ["getJoinerOverview (/joiner)", () => trips.getJoinerOverview(me.id)],
    ["getSuggestedTrips (/joiner)", () => trips.getSuggestedTrips(me.id, 3)],
    ["getJoinerRequests (page 1)", () => requests.getJoinerRequests(me.id, { page: 1, limit: 12 })],
    ["getOrganizerTrips (page 1)", () => trips.getOrganizerTrips(me.id, { page: 1, limit: 12 })],
    ["getOrganizerTrips (page 20)", () => trips.getOrganizerTrips(me.id, { page: 20, limit: 12 })],
    ["getOrganizerStats (/organizer layout)", () => trips.getOrganizerStats(me.id)],
    ["listTripPeople (requests dialog)", () => requests.listTripPeople(trip.id, today)],
    ["countUnread (every signed-in layout)", () => chat.countUnread(me.id)],
    ["listInbox (/joiner/messages)", () => chat.listInbox(me.id)],
    ["listMessages after (chat poll)", () => chat.listMessages(conv.id, { after: new Date(Date.now() - 86_400_000) })],
  ];

  const summary: string[] = [];
  for (const [name, run] of cases) {
    captured.length = 0;
    await run();
    const statements = [...captured];
    console.log(`\n${"=".repeat(100)}\n${name}: ${statements.length} statement(s)`);
    let total = 0;
    for (const [i, s] of statements.entries()) {
      const rows = await explainer.unsafe(`explain (analyze, buffers, format text) ${s.query}`, s.params as never);
      const lines = rows.map((r) => String(r["QUERY PLAN"]));
      const exec = Number(lines.find((l) => l.startsWith("Execution Time"))?.match(/[\d.]+/)?.[0] ?? 0);
      const plan = Number(lines.find((l) => l.startsWith("Planning Time"))?.match(/[\d.]+/)?.[0] ?? 0);
      total += exec + plan;
      const seq = lines.filter((l) => /Seq Scan on (trips|trip_members|trip_requests|messages|conversations|conversation_reads)\b/.test(l)).map((l) => l.trim().replace(/\s+\(cost=.*$/, "").replace(/^->\s*/, ""));
      console.log(`\n-- statement ${i + 1}: execution ${exec.toFixed(1)} ms, planning ${plan.toFixed(1)} ms${seq.length ? ` · SEQ SCANS: ${[...new Set(seq)].join("; ")}` : ""}`);
      console.log(s.query.replace(/\s+/g, " ").slice(0, 600));
      console.log(lines.slice(0, 40).join("\n"));
    }
    summary.push(`${name.padEnd(42)} ${String(statements.length).padStart(2)} stmt  ${total.toFixed(1).padStart(8)} ms`);
  }
  console.log(`\n${"=".repeat(100)}\nSUMMARY (execution + planning, single call, idle database)\n${summary.join("\n")}`);
  await explainer.end();
  await client.end();
  process.exit(0);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.stack ?? e.message : e);
  process.exit(1);
});
