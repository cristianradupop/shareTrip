// Load test (specs/load-test-72k): samples pg_stat_activity on tripshare_load every 2 s for N seconds
// while k6 runs, and reports connection counts and the slowest queries seen (normalised text).
// Run: pnpm exec tsx --env-file=.env.load scripts/load-db-sample.ts [seconds] > ../load/results/db-sample.txt
import postgres from "postgres";

async function main() {
  if (process.env.LOAD_TEST !== "1") throw new Error("Refusing to run: use --env-file=.env.load");
  const seconds = Number(process.argv[2] ?? 90);
  const sql = postgres(process.env.DIRECT_URL!, { max: 1, onnotice: () => {} });
  const slow = new Map<string, { maxMs: number; seen: number }>();
  const counts: { active: number; idle: number; total: number }[] = [];
  for (let t = 0; t < seconds; t += 2) {
    const rows = await sql`
      select state, extract(epoch from (now() - query_start)) * 1000 as ms, query
      from pg_stat_activity where datname = 'tripshare_load' and pid <> pg_backend_pid()`;
    counts.push({
      active: rows.filter((r) => r.state === "active").length,
      idle: rows.filter((r) => r.state === "idle").length,
      total: rows.length,
    });
    for (const r of rows) {
      if (r.state !== "active" || !r.query) continue;
      const key = String(r.query).replace(/\$\d+/g, "?").replace(/\s+/g, " ").slice(0, 220);
      const cur = slow.get(key) ?? { maxMs: 0, seen: 0 };
      slow.set(key, { maxMs: Math.max(cur.maxMs, Number(r.ms)), seen: cur.seen + 1 });
    }
    await new Promise((r) => setTimeout(r, 2000));
  }
  const avg = (k: "active" | "idle" | "total") => (counts.reduce((a, c) => a + c[k], 0) / counts.length).toFixed(1);
  const max = (k: "active" | "idle" | "total") => Math.max(...counts.map((c) => c[k]));
  console.log(`Samples: ${counts.length} over ${seconds} s`);
  console.log(`Connections  active avg ${avg("active")} max ${max("active")} · idle avg ${avg("idle")} · total max ${max("total")}`);
  console.log("\nQueries most often caught running (seen = samples in which it was active):");
  for (const [q, v] of [...slow.entries()].sort((a, b) => b[1].seen - a[1].seen).slice(0, 12)) {
    console.log(`seen ${String(v.seen).padStart(3)} · max ${v.maxMs.toFixed(0).padStart(5)} ms · ${q}`);
  }
  await sql.end();
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
