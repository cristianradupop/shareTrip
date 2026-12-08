# Runbook: backup, restore and rollback

What to do when a release breaks the site or data is lost. Free tier only: Vercel Hobby, Supabase Free, GitHub Actions.

## What we have

| Piece | Where | Kept |
|---|---|---|
| Code | GitHub `main`, every release is one squash commit | forever |
| Deployments | Vercel, two projects (frontend `server-admin`, backend `server-app`) | every deployment |
| Database | `.github/workflows/backup.yml`: daily 02:17 UTC, `pg_dump` of schemas `public` + `drizzle`, encrypted (AES-256) | 30 days, as Actions artifacts |
| Photos and ID images | Supabase Storage buckets `profile-photos`, `id-documents` | **not backed up** (only in Supabase) |
| Who changed what | table `audit_events` (append-only) | in the database, so in the backup |

Secrets for the backup live in the GitHub environment `production`: `DIRECT_URL` (already used by `migrate.yml`) and `BACKUP_PASSPHRASE` (at least 20 characters; also kept in the team's password manager: without it no backup can be opened).

## Health first

- `https://www.sharetrip.win/api/health`: the app is up (no database touched).
- `https://www.sharetrip.win/api/health/db`: the database answers (`200 {"status":"ok","db":"up"}`, else `503`).
- `.github/workflows/deploy-smoke.yml` checks both, plus the security headers, after every production deploy.
- Logs: Vercel → project → Logs (Hobby keeps them for a short time only). Server logs carry only an error name and code, never personal data.

## 1. A release broke the site (code problem)

1. **Fastest, 1 minute:** Vercel → the broken project → Deployments → the previous good production deployment → `...` → **Instant Rollback** (on Hobby: to the deployment just before). Do it in both projects if both changed. Check `/api/health` and the landing page.
2. Instant Rollback pins production: new merges no longer go live until you press **Undo Rollback** (or promote a deployment). So next:
3. **Fix in git:** on GitHub, open the merged PR → **Revert** → this opens a revert PR → CI green → squash merge. Vercel deploys the revert.
4. Then undo the rollback in Vercel so `main` deploys again, and redo the change in a new PR.

Database: migrations only **add** (columns, tables), so the old code still works with the new schema and a code rollback needs no database step. Never write a migration that drops or renames in the same release that stops using it (ADR 0003).

## 2. Data was lost or corrupted (database problem)

1. Stop the damage: if a script or a bug is still writing, roll back the code (section 1) first.
2. Download the backup: GitHub → Actions → **Backup database** → the last run before the incident → Artifacts → `sharetrip-<date>.dump.gpg`. (To take a fresh one first: **Run workflow**.)
3. Decrypt (asks for `BACKUP_PASSPHRASE`):
   ```sh
   gpg --output sharetrip.dump --decrypt sharetrip-<date>.dump.gpg
   ```
4. **Try it on a local database first, never straight on production:**
   ```sh
   createdb sharetrip_restore_test
   pg_restore --no-owner --no-privileges --dbname=sharetrip_restore_test sharetrip.dump
   psql sharetrip_restore_test -c 'select count(*) from "user"; select count(*) from trips;'
   ```
5. Choose the scope:
   - **One table or a few rows** (usual case): copy only what is missing from the restored copy, for example with `pg_dump --data-only --table=trips sharetrip_restore_test` and a reviewed `insert ... on conflict do nothing`. Write down every statement in the incident note.
   - **Whole database** (only with both team members' OK, the site loses everything written after the backup): put the site in maintenance (Vercel Instant Rollback to a page or pause), then
     ```sh
     pg_restore --clean --if-exists --no-owner --no-privileges --dbname="$DIRECT_URL" sharetrip.dump
     ```
     `DIRECT_URL` is the session pooler (port 5432), never the transaction pooler (6543).
6. Check `/api/health/db`, log in as the demo user `alex`, open the feed and one trip.
7. Delete the decrypted `sharetrip.dump` and the local test database: they hold personal data.

## 3. Test the backup once a month

Run step 2.2–2.4 on the newest artifact and compare the counts with the live site's admin dashboard. A backup nobody has restored is not a backup.

## Demo data vs real data

Demo accounts use `@demo.test` addresses (`pnpm db:seed-demo`, `pnpm db:seed-ratings`) and live in the same database as real users (security audit L3). Any cleanup of demo data must filter on `email like '%@demo.test'` and be run with `--dry-run` first where the script offers it. Before a real public launch, move demo data to a second free Supabase project or delete it.
