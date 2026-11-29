#!/usr/bin/env bash
# Load test (specs/load-test-72k): writes server-app/.env.load (gitignored) from .env.local, pointing
# the database at the local "tripshare_load" and Storage at the SEPARATE Supabase load-test project.
# Asks for that project's URL and secret key; the key is read silently and never printed.
set -euo pipefail
cd "$(dirname "$0")/.."

[ -f .env.local ] || { echo "Lipseste server-app/.env.local"; exit 1; }
read -r -p "Project URL al proiectului Supabase de TEST (https://....supabase.co): " LOAD_SUPABASE_URL
read -r -s -p "Secret key al proiectului de TEST (sb_secret_..., nu se afiseaza): " LOAD_SUPABASE_SECRET_KEY; echo

LOAD_SUPABASE_URL="$LOAD_SUPABASE_URL" LOAD_SUPABASE_SECRET_KEY="$LOAD_SUPABASE_SECRET_KEY" node -e '
const fs = require("fs");
const src = fs.readFileSync(".env.local", "utf8");
const get = (k) => (src.match(new RegExp("^" + k + "=\"?([^\"\\r\\n]*)", "m")) || [])[1] || "";
const url = process.env.LOAD_SUPABASE_URL.trim().replace(/\/+$/, "");
const key = process.env.LOAD_SUPABASE_SECRET_KEY.trim();
if (!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url)) { console.error("URL invalid: trebuie sa arate ca https://<ref>.supabase.co"); process.exit(1); }
if (!key.startsWith("sb_secret_")) { console.error("Cheia trebuie sa inceapa cu sb_secret_"); process.exit(1); }
if (url === get("SUPABASE_URL").replace(/\/+$/, "")) { console.error("Acesta e proiectul din .env.local, nu unul separat de test. Nimic nu a fost scris."); process.exit(1); }
const db = (k) => { const u = new URL(get(k)); if (!["localhost", "127.0.0.1", "::1"].includes(u.hostname)) { console.error(k + " din .env.local nu e local; rulez doar pe Postgres local."); process.exit(1); } u.pathname = "/tripshare_load"; return u.toString(); };
let out = src;
const set = (k, v) => { const re = new RegExp("^" + k + "=.*$", "m"); out = re.test(out) ? out.replace(re, k + "=" + v) : out + (out.endsWith("\n") ? "" : "\n") + k + "=" + v + "\n"; };
set("DATABASE_URL", db("DATABASE_URL"));
set("DIRECT_URL", db("DIRECT_URL"));
set("SUPABASE_URL", url);
set("SUPABASE_SECRET_KEY", key);
set("LOAD_TEST", "1");
fs.writeFileSync(".env.load", out);
console.log("server-app/.env.load scris: baza tripshare_load + proiectul Supabase de test.");
'
echo "Gata. Spune-i lui Claude ca poate continua."
