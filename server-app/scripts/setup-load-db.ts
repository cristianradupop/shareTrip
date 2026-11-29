// Load test (specs/load-test-72k): creates the local "tripshare_load" database, sets it to UTC
// like Supabase, and applies every migration in ./drizzle. Safe to run many times.
// Reads DIRECT_URL (the local dev database) only to reach the same local server; refuses anything not on localhost.
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";

const LOAD_DB = "tripshare_load";

async function main() {
  const source = process.env.DIRECT_URL;
  if (!source) throw new Error("DIRECT_URL is not set");
  const url = new URL(source);
  if (!["localhost", "127.0.0.1", "::1"].includes(url.hostname)) {
    throw new Error(`Refusing to run: DIRECT_URL points at ${url.hostname}, not at a local Postgres`);
  }

  const admin = postgres(source, { max: 1, onnotice: () => {} });
  const [exists] = await admin`select 1 from pg_database where datname = ${LOAD_DB}`;
  if (!exists) {
    await admin.unsafe(`create database ${LOAD_DB}`);
    console.log(`Database "${LOAD_DB}" created`);
  } else {
    console.log(`Database "${LOAD_DB}" already exists`);
  }
  await admin.unsafe(`alter database ${LOAD_DB} set timezone to 'UTC'`);
  await admin.end();

  url.pathname = `/${LOAD_DB}`;
  const client = postgres(url.toString(), { max: 1, onnotice: () => {} });
  await migrate(drizzle(client), { migrationsFolder: "./drizzle" });
  const [{ n }] = await client`select count(*)::int as n from drizzle.__drizzle_migrations`;
  const [{ tz }] = await client`select current_setting('TimeZone') as tz`;
  console.log(`Migrations applied: ${n} · TimeZone: ${tz}`);
  await client.end();
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
