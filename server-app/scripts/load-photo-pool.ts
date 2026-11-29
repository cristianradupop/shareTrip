// Load test (specs/load-test-72k): fills the SEPARATE Supabase load-test bucket with a pool of real
// travel-style photos (0.2-2 MB, JPG) under trips/pool/, and writes load/photo-pool.json with their
// public URLs for the seed script. Photos come from picsum.photos (Unsplash images); they go straight
// from download to upload, nothing is stored on disk. Safe to re-run: existing pool files are skipped.
// Run: pnpm exec tsx --env-file=.env.load scripts/load-photo-pool.ts [count]
import { mkdirSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const COUNT = Number(process.argv[2] ?? 600);
const MAX_BYTES = 2 * 1024 * 1024;
// Size mix: small, medium and large originals, like real phone and camera uploads.
const SIZES: [number, number][] = [
  [1600, 1067], [2400, 1600], [3000, 2000], [3600, 2400], [4000, 2667], [4000, 2667], [3024, 4032], [2000, 1333],
];

async function main() {
  if (process.env.LOAD_TEST !== "1") throw new Error("Refusing to run: use --env-file=.env.load (LOAD_TEST=1 missing)");
  const { SUPABASE_URL, SUPABASE_SECRET_KEY } = process.env;
  const bucket = process.env.SUPABASE_PHOTOS_BUCKET || "profile-photos";
  if (!SUPABASE_URL || !SUPABASE_SECRET_KEY) throw new Error("SUPABASE_URL / SUPABASE_SECRET_KEY missing in .env.load");
  const supabase = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, { auth: { persistSession: false } });

  const listed = await supabase.storage.from(bucket).list("trips/pool", { limit: 10000 });
  if (listed.error) throw listed.error;
  const existing = new Set(listed.data.map((f) => f.name));

  const pool: { url: string; bytes: number; width: number; height: number }[] = [];
  let uploaded = 0, skipped = 0, totalBytes = 0;
  for (let i = 0; i < COUNT; i++) {
    const name = `${String(i).padStart(4, "0")}.jpg`;
    const path = `trips/pool/${name}`;
    let [w, h] = SIZES[i % SIZES.length];
    const publicUrl = supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl;
    if (existing.has(name)) {
      const size = listed.data.find((f) => f.name === name)?.metadata?.size ?? 0;
      pool.push({ url: publicUrl, bytes: size, width: w, height: h });
      skipped++;
      totalBytes += size;
      continue;
    }
    let body: ArrayBuffer | null = null;
    for (let attempt = 0; attempt < 4 && !body; attempt++) {
      const res = await fetch(`https://picsum.photos/seed/tt-load-${i}/${w}/${h}.jpg`);
      if (!res.ok) { await new Promise((r) => setTimeout(r, 1000 * (attempt + 1))); continue; }
      const buf = await res.arrayBuffer();
      if (buf.byteLength > MAX_BYTES) { w = Math.round(w * 0.75); h = Math.round(h * 0.75); continue; }
      body = buf;
    }
    if (!body) throw new Error(`Could not download photo ${i}`);
    const up = await supabase.storage.from(bucket).upload(path, body, { contentType: "image/jpeg", upsert: false });
    if (up.error) throw up.error;
    pool.push({ url: publicUrl, bytes: body.byteLength, width: w, height: h });
    uploaded++;
    totalBytes += body.byteLength;
    if ((i + 1) % 50 === 0) console.log(`${i + 1}/${COUNT} · ${(totalBytes / 1024 / 1024).toFixed(0)} MB`);
  }

  mkdirSync("../load", { recursive: true });
  writeFileSync("../load/photo-pool.json", JSON.stringify(pool, null, 1));
  console.log(`Pool ready: ${pool.length} photos (${uploaded} uploaded, ${skipped} already there), ${(totalBytes / 1024 / 1024).toFixed(0)} MB total → load/photo-pool.json`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
