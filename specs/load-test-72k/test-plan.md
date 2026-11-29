# Plan de testare a performanței: 300 de utilizatori, 72.000 de excursii

Status: propunere, 2026-11-29 · Autor: Anca (cu Claude) · Pentru: echipa TripTogether

## 1. Obiectiv

Vrem să știm cât de repede se încarcă paginile când în baza de date sunt **72.000 de excursii** (≈ 240 pe utilizator) și **300 de utilizatori** folosesc aplicația în același timp: își încarcă datele proprii, urcă poze, navighează și scriu pe chat. Din măsurători ies, în ordinea impactului, optimizările care scad timpul de încărcare.

Rezultatul final: un raport cu timpii de bază, cauzele găsite și timpii după fiecare optimizare (tabel înainte/după).

## 2. Ce măsurăm și ce ținte propunem

| Nivel | Metrică | Unealtă | Țintă propusă |
|---|---|---|---|
| Pagină (browser) | LCP, FCP, TTFB, CLS, total KB, KB poze | Lighthouse CI / Playwright, profil „Slow 4G” + CPU 4× | LCP p75 < 2,5 s, CLS < 0,1 |
| API (server-app) | latență p50 / p95 / p99, erori, cereri/s | k6 | p95 < 300 ms la citiri, < 1,5 s la upload poză |
| Bază de date | durata fiecărei interogări, rânduri citite, buffers | `pg_stat_statements`, `EXPLAIN (ANALYZE, BUFFERS)` | nicio interogare din pagini > 50 ms |
| Poze | dimensiune servită pe card, format, număr transformări | Lighthouse + log Next | thumbnail ≤ 60 KB, WebP/AVIF |

Rulăm fiecare măsurătoare de 5 ori și raportăm mediana, la rece (cache gol) și la cald.

## 3. Unde rulăm (nu în producție)

Testul **nu** rulează pe https://share-trip-inky.vercel.app și nici pe baza Supabase live:
- Supabase free are 500 MB pentru baza de date și 1 GB pentru Storage. 72.000 de poze de 0,2–2 MB depășesc de câteva ori Storage-ul.
- Vercel Hobby are o cotă lunară de optimizări de imagini și limite de folosire corectă. Un test de încărcare le-ar consuma pentru tot proiectul.
- Limitele de login și signup (10 conturi pe IP pe oră) ar bloca testul, iar datele reale ale userilor s-ar amesteca cu cele de test.

**Mediul propus**
1. **Bază de date:** o bază locală separată, `tripshare_load`, pe PostgreSQL 18 (localhost:5432, fus orar UTC), creată ca `tripshare` cu `server-app/scripts/setup-local-db.sh`. Migrațiile se aplică cu `pnpm db:migrate`.
2. **Aplicații:** `pnpm build`, apoi `pnpm start` local, adică exact build-ul de producție.
3. **Poze:** un proiect Supabase **separat și gratuit**, `tripshare-loadtest`, cu un bucket public. Ca să încăpem în 1 GB, cele 72.000 de excursii folosesc un **set de ~600 de poze reale** (0,2–2 MB, JPG/PNG), refolosite. Uploadurile din test (vezi S4) se adaugă peste acest set.
4. **Opțional, la final:** o singură rulare scurtă pe un preview Vercel legat de proiectul Supabase de test. Ea arată efectul serverless: cold start, regiunea `fra1` față de regiunea bazei de date și pooler-ul. Local nu le vedem.

## 4. Datele de test

Un script nou, `pnpm db:seed-load` (în `server-app/scripts/`), care **refuză să ruleze** dacă baza nu se numește `tripshare_load`:

| Ce | Volum | Detalii |
|---|---|---|
| Utilizatori | 300 | parolă comună de test; hash-ul se calculează o singură dată, inserare directă |
| Sesiuni | 300 | create direct în `session`, ca testul să nu treacă prin limita de login |
| Excursii | 72.000 | 240 pe utilizator; plecări în următoarele 18 luni plus 20% în trecut; 10% anulate; ~150 de orașe; poză din setul de 600 |
| Membri aprobați | ~216.000 | în medie 3 pe excursie |
| Cereri de alăturare | ~100.000 | pending, approved și declined |
| Chat | ~7.200 de chaturi de grup, ~144.000 de mesaje | 10% dintre excursii, ~20 de mesaje fiecare |

Inserarea se face în loturi de 5.000 de rânduri. La final se rulează `ANALYZE`, ca Postgres să aibă statistici reale.

## 5. Scenariile de încărcare (k6)

k6 e gratuit și rulează local. Scripturile vor sta în `load/` la rădăcina proiectului.

| Scenariu | Pondere | Ce face un user virtual |
|---|---|---|
| S1 Vizitator anonim | 35% | `/`, `/api/feed`, `/api/feed/cities`, încă 4 pagini prin cursor, filtru pe oraș |
| S2 Joiner | 30% | `/joiner`, `/joiner/trips`, `/joiner/requests`, `/joiner/trips/[id]`, cere să se alăture unei excursii |
| S3 Organizator | 20% | `/organizer` (240 de excursii), dialogul de cereri, aprobă sau respinge |
| S4 Upload | 5% | creează o excursie cu poză proprie de 0,5–2 MB (`POST /api/trips`, multipart), apoi o editează și schimbă poza |
| S5 Chat | 10% | ține `/joiner/messages` deschis: verificare la 5 s, trimite un mesaj la ~1 min |

**Profiluri de încărcare**
- **Bază:** 0 → 300 de utilizatori în 5 minute, menținut 15 minute, cu 5–15 s de pauză de gândire între pași.
- **Vârf:** 300 de utilizatori în 30 de secunde, menținut 3 minute.
- **Anduranță (opțional):** 150 de utilizatori timp de o oră, ca să vedem dacă timpii cresc în timp (pooler, memorie).

În paralel, pentru paginile cheie (`/`, `/joiner`, `/organizer`, `/joiner/messages`) rulăm Lighthouse cu Playwright **în timpul** profilului de bază. Așa vedem cum arată pagina sub încărcare, nu doar pe un server liber.

## 6. Ce suspectăm deja (ipoteze de verificat)

Citind codul, iată ce ne așteptăm să devină lent la 72.000 de excursii. Testul confirmă sau infirmă fiecare punct; ordinea e după impactul estimat.

1. **Numărul de membri din feed se calculează pe tot tabelul.** `joinedCounts` (`server-app/src/data/trips.ts:14`) face `GROUP BY` pe toți cei ~216.000 de membri la **fiecare** cerere de feed, deși pagina arată doar 20 de excursii.
   **Optimizare:** numărare doar pentru cele 20 de rânduri (subinterogare corelată sau `LATERAL`), sau o coloană `joined_count` actualizată la aprobare și la plecarea din excursie.
2. **Indexul nu se potrivește cu sortarea feed-ului.** Feed-ul filtrează după `status` și `departure_date` și sortează după `(created_at desc, id desc)`. Indexul existent `trips_created_at_idx` acoperă doar `created_at`.
   **Optimizare:** un index parțial `(created_at desc, id desc) where status in ('active','full')`.
3. **Lista de orașe scanează toată tabela la fiecare vizită.** `getActiveCities` (`trips.ts:301`) grupează toate excursiile vizibile și răspunde cu `no-store`.
   **Optimizare:** cache de 60 s pe server, sau o listă de orașe calculată separat.
4. **Pozele nu sunt redimensionate la upload.** Se stochează originalul, de până la 2 MB (`PHOTO_MAX_BYTES`). Feed-ul depinde de optimizarea de imagini Next/Vercel, care pe Hobby are cotă lunară; cu mii de coperți distincte, cota se termină și pozele încetinesc sau cad.
   **Optimizare:** la upload, server-app generează cu `sharp` o copertă (~1600 px) și un thumbnail (~400 px) în WebP. Feed-ul folosește thumbnail-ul cu `sizes` corect, `priority` doar pentru primul rând și încărcare leneșă mai jos.
5. **Dashboard-ul organizatorului încarcă toate excursiile.** Sunt 240 pe organizator, fără paginare, iar `pendingCounts` (`trips.ts:22`) grupează tot tabelul de cereri.
   **Optimizare:** paginare și numărare doar pentru rândurile afișate.
6. **Inbox-ul are multe conversații de grup.** `listInbox` (`server-app/src/data/chat.ts:173`) întoarce toate chaturile de grup ale userului (până la 240), fiecare cu număr de participanți și ultimul mesaj.
   **Optimizare:** paginare (de exemplu 30 de conversații) și chaturi de grup listate doar după primul mesaj.
7. **Verificările periodice ale chat-ului.** 300 de useri × o cerere la 5 s = ~60 de cereri pe secundă de funcții serverless.
   **Optimizare:** intervalul crește treptat când nu apar mesaje noi (5 s → 15 s → 30 s).
8. **Pagina principală se generează la fiecare cerere.** `/` e randată pe server la fiecare vizită, iar Cache Components e oprit intenționat.
   **Optimizare:** cache scurt (30–60 s) doar pentru prima pagină de feed a vizitatorilor anonimi.
9. **Conexiunile la baza de date.** Măsurăm câte conexiuni folosește pooler-ul la 300 de useri și dacă apar cereri care așteaptă o conexiune.

## 7. Pașii

| Pas | Ce | Rezultat |
|---|---|---|
| 1 | Baza `tripshare_load`, proiectul Supabase de test, setul de 600 de poze | mediu pregătit |
| 2 | `db:seed-load` + `ANALYZE` | 72.000 de excursii în baza de test |
| 3 | Scripturile k6 (S1–S5) și scriptul Lighthouse | `load/` în repo |
| 4 | Rularea de bază (profilul de bază + vârf) | raportul „înainte” |
| 5 | `EXPLAIN ANALYZE` pe cele mai lente 10 interogări din `pg_stat_statements` | ipotezele de la secțiunea 6 confirmate sau infirmate |
| 6 | Optimizările confirmate, câte un PR pe rând, prin fluxul harness | PR-uri mici, migrații doar aditive (ADR 0003) |
| 7 | Rerulare după fiecare optimizare | tabel înainte/după |
| 8 | Opțional: o rulare scurtă pe un preview Vercel legat de Supabase-ul de test | efectul serverless real |

### Cum se rulează (pașii 1–4)

```bash
# o singură dată: baza de test, mediul, pozele, datele
cd server-app
pnpm exec tsx --env-file=.env.local scripts/setup-load-db.ts      # creează tripshare_load (UTC) + migrații
bash scripts/setup-load-env.sh                                    # scrie .env.load (proiectul Supabase de test)
pnpm exec tsx --env-file=.env.load scripts/setup-storage.ts       # bucket-ul în proiectul de test
pnpm exec tsx --env-file=.env.load scripts/load-photo-pool.ts     # 600 de poze -> load/photo-pool.json
pnpm exec tsx --env-file=.env.load scripts/seed-load.ts           # 72.000 de excursii -> load/sessions.json
cd .. && node -e "..."  # (opțional) load/fixtures/photo-0..7.jpg pentru upload, din load/photo-pool.json

# la fiecare măsurătoare: build-ul de producție pe datele de test
pnpm build
(cd server-app && node --env-file=.env.load node_modules/next/dist/bin/next start -p 3001) &
(cd server-admin && node node_modules/next/dist/bin/next start -p 3000) &

cd load
k6 run scenarios.js                                   # smoke: 1 user per scenariu
k6 run -e PROFILE=base scenarios.js                   # 300 de useri, 21 min
k6 run -e PROFILE=spike scenarios.js                  # vârf, 4 min
cd .. && LABEL=idle node load/page-metrics.cjs        # paginile în browser, 5 rulări
LABEL=during-base node load/page-metrics.cjs          # la fel, în timp ce k6 base ține 300 de useri
```

k6 e instalat portabil în `%LOCALAPPDATA%\k6\k6-v2.4.0-windows-amd64\k6.exe`. Rezultatele ajung în `load/results/` (ignorat de git).

## 8. Raportul final

Pentru fiecare pagină și endpoint, câte un rând: p50 / p95 / p99 înainte și după, LCP înainte și după, KB de poze înainte și după, plus cauza și PR-ul care a rezolvat-o. Raportul ajunge în `specs/load-test-72k/report.md`, cu capturile Lighthouse.

## 9. Decizii de luat înainte de pasul 1

- **Pozele:** un proiect Supabase separat, gratuit (recomandat), sau un server local de poze? Serverul local cere o excepție temporară în `remotePatterns`.
- **Rularea pe Vercel preview (pasul 8):** o facem sau ne oprim la măsurătorile locale?
- **Țintele de la secțiunea 2:** le păstrăm sau le ajustăm pentru demo?
