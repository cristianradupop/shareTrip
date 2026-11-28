#!/usr/bin/env bash
# Creates a separate "tripshare" database on PostgreSQL 18 (localhost:5432) and
# points server-app/.env.local at it. The existing "postgres" database belongs to
# another project and is left untouched.
# The password is read silently and never printed.
set -euo pipefail
cd "$(dirname "$0")/../.."
PSQL="/c/Program Files/PostgreSQL/18/bin/psql.exe"
ENV_FILE="server-app/.env.local"
DB="tripshare"

read -r -s -p "Parola userului postgres pentru PostgreSQL 18 (nu se afiseaza): " PGPASSWORD; echo
export PGPASSWORD

if ! ERR=$("$PSQL" -w -h localhost -p 5432 -U postgres -d postgres -tAc "select 1" 2>&1 >/dev/null); then
  echo "Conexiunea a esuat. Nimic nu a fost schimbat. Eroarea Postgres:"
  echo "$ERR" | sed 's/^/  /'
  exit 1
fi

if [ "$("$PSQL" -w -h localhost -p 5432 -U postgres -d postgres -tAc "select 1 from pg_database where datname='$DB'")" != "1" ]; then
  "$PSQL" -w -h localhost -p 5432 -U postgres -d postgres -c "create database $DB" >/dev/null && echo "Baza $DB a fost creata."
fi

TABLES=$("$PSQL" -w -h localhost -p 5432 -U postgres -d "$DB" -tAc "select count(*) from information_schema.tables where table_schema='public'")
MIGS=$("$PSQL" -w -h localhost -p 5432 -U postgres -d "$DB" -tAc "select count(*) from drizzle.__drizzle_migrations" 2>/dev/null || echo "?")
echo "Conectat la baza '$DB': $TABLES tabele in public, $MIGS migratii aplicate."

[ -f "$ENV_FILE.bak-before-local-db" ] || cp "$ENV_FILE" "$ENV_FILE.bak-before-local-db"
ENC=$(node -e 'process.stdout.write(encodeURIComponent(process.env.PGPASSWORD))')
URL="postgresql://postgres:${ENC}@localhost:5432/${DB}"
URL="$URL" node -e '
const fs = require("fs"); const f = process.argv[1]; let t = fs.readFileSync(f, "utf8");
for (const k of ["DATABASE_URL", "DIRECT_URL"]) {
  const re = new RegExp("^" + k + "=.*$", "m");
  t = re.test(t) ? t.replace(re, k + "=" + process.env.URL) : t + (t.endsWith("\n") ? "" : "\n") + k + "=" + process.env.URL + "\n";
}
fs.writeFileSync(f, t);' "$ENV_FILE"
echo "server-app/.env.local indica acum spre localhost:5432/$DB (copie veche: server-app/.env.local.bak-before-local-db)."
echo "Gata. Spune-i lui Claude ca poate continua."
