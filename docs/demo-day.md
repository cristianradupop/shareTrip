# Scenariul pentru Demo Day

Durata țintă: 8–10 minute. Totul se face pe site-ul live, https://www.sharetrip.win. Conturile demo au toate parola `Demo-Pass-123!`.

## Cu o zi înainte

- [ ] `https://www.sharetrip.win/api/health/db` răspunde `{"status":"ok","db":"up"}`.
- [ ] Ultimul run **Backup database** din GitHub Actions e verde.
- [ ] Ultimul **Post-deploy smoke** pe `main` e verde.
- [ ] Contul `alex` intră; Praga apare la *Past trips* **fără** recenzie (altfel: `pnpm db:seed-ratings --dry-run`, apoi fără `--dry-run`).
- [ ] La *Barcelona* (organizată de `maria`) `alex` nu e încă membru și nu are cerere în așteptare; altfel alege altă excursie viitoare a Mariei.
- [ ] Două ferestre de browser: una normală (alex), una privată (maria). Telefonul la îndemână, pe Wi-Fi.
- [ ] O poză de profil (JPG sub 2 MB) pe desktop, pentru înscriere.

## Scenariul

| # | Cine | Ce faci | Ce spui |
|---|---|---|---|
| 1 | vizitator | Deschizi pagina principală, derulezi feed-ul, filtrezi după lună și oraș | Oricine vede excursiile, fără cont |
| 2 | vizitator | Schimbi limba (de ex. Română → English), deschizi o excursie | 7 limbi; datele de contact ale oamenilor nu sunt publice |
| 3 | vizitator | Bannerul de cookie-uri → *Settings*, apoi `/privacy` | Analytics doar cu acord, fără IP brut |
| 4 | nou | `/signup`: completezi greșit (sub 18 ani, câmp gol) → erorile; apoi corect, cu poză | Validare pe client **și** pe server |
| 5 | alex | Login `alex`, deschizi *Barcelona* → *Join* | Organizatorul aprobă fiecare cerere |
| 6 | maria | În fereastra privată login `maria` → *Organizer* → cereri → **Approve** | Rolul de organizator e pe excursie, nu pe cont |
| 7 | alex + maria | *Messages*: alex scrie în chatul excursiei, maria răspunde | Chat pe grup, limită de mesaje pe minut |
| 8 | alex | *My Trips* → *Past trips* → **Prague** → stele + comentariu → *Submit review* | Ratingul apare pe pagina organizatorului |
| 9 | alex | *Organize a trip*: creezi o excursie cu poză și detalii de cazare | Notează titlul: o anulezi la final |
| 10 | alex | Pe telefon: același cont, aceeași excursie | Merge pe orice dispozitiv |
| 11 | admin | Login admin → `/admin`: utilizatori, jurnal de audit (se văd pașii de mai sus) | Fiecare schimbare e înregistrată |
| 12 | — | `curl -I https://www.sharetrip.win` și `/api/health/db`; GitHub: CI, backup, smoke | Pregătirea pentru producție, vezi `specs/production-readiness/` |

## Dacă ceva nu merge

- **Pagina nu se încarcă:** `/api/health/db`. Dacă dă 503, baza de date nu răspunde: treci la capturile de ecran din `specs/*/screenshots/` și explici health check-ul.
- **Ultimul deploy e stricat:** Vercel → *Instant Rollback* (`docs/runbook-restore-rollback.md`, secțiunea 1), un minut.
- **Mailul de resetare a parolei nu vine:** conturile `@demo.test` nu primesc mail; arată resetarea doar cu un cont cu adresă reală.

## După demo

- [ ] Anulează excursia creată la pasul 9.
- [ ] Contul creat la pasul 4: șterge-l din `/admin` dacă nu-l mai folosiți.
