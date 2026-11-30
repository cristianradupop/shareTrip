// Creates the public bucket for profile photos (JPG/PNG, max 2 MB) and the private bucket
// for identity documents. Safe to run many times.
import { createClient } from "@supabase/supabase-js";

async function main() {
  const { SUPABASE_URL, SUPABASE_SECRET_KEY } = process.env;
  if (!SUPABASE_URL || !SUPABASE_SECRET_KEY) {
    throw new Error("Set SUPABASE_URL and SUPABASE_SECRET_KEY in .env.local");
  }

  const supabase = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, {
    auth: { persistSession: false },
  });

  const buckets = [
    { name: process.env.SUPABASE_PHOTOS_BUCKET || "profile-photos", public: true },
    { name: process.env.SUPABASE_ID_BUCKET || "id-documents", public: false },
  ];

  for (const { name, public: isPublic } of buckets) {
    const existing = await supabase.storage.getBucket(name);
    if (existing.data) {
      console.log(`Bucket "${name}" already exists`);
      continue;
    }

    const { error } = await supabase.storage.createBucket(name, {
      public: isPublic,
      fileSizeLimit: 2 * 1024 * 1024,
      allowedMimeTypes: ["image/jpeg", "image/png"],
    });
    if (error) throw error;
    console.log(`Bucket "${name}" created (${isPublic ? "public" : "private"})`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
